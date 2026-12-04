import type { INestApplicationContext } from '@nestjs/common';
import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { QuotaDeferred } from '@noticelens/llm';
import {
  ENRICH_JOB_CHUNK_EMBED,
  ENRICH_JOB_DETECT_TRANSLATE,
  ENRICH_JOB_SUMMARIZE_EXTRACT,
  MATCH_JOB_TENDER_AGAINST_PROFILES,
  chunkEmbedJobKey,
  detectTranslateJobKey,
  matchTenderJobKey,
  summarizeJobKey,
  type NormalizedNotice,
} from '@noticelens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createWorkerApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import { enqueueEnrichBacklog } from '../src/enrich/backlog';
import { chunkEmbed } from '../src/enrich/chunk-embed';
import { versionDocument } from '../src/enrich/sections';
import type { EnrichDeps } from '../src/enrich/deps';
import { detectTranslate } from '../src/enrich/detect-translate';
import { runEnrichJob } from '../src/enrich/stage-runner';
import { requestSummary, summarizeExtract } from '../src/enrich/summarize-extract';
import { contentHash } from '../src/ingest/canonical.js';
import { upsertNotice } from '../src/ingest/upsert.service.js';
import { createLogger } from '../src/logger/logger';
import { ENRICH_DEPS } from '../src/tokens';
import { eventually } from './support';

const DIMENSIONS = 384;
const SOURCE_DESCRIPTION = 'Straßenbau auf 12 km mit einem Wert von 250.000 EUR. Frist 31.12.2026.';
const TRANSLATED = {
  titleEn: 'Road works',
  descriptionEn: 'Road construction over 12 km with a value of 250,000 EUR. Deadline 31.12.2026.',
};

let sequence = 0;

function notice(overrides: Partial<NormalizedNotice> = {}): NormalizedNotice {
  sequence += 1;
  return {
    publicationNumber: `${String(100000 + sequence)}-2026`,
    noticeType: 'cn-standard',
    procedureType: 'open',
    originalLanguage: 'de',
    titleOriginal: 'Straßenbau',
    descriptionOriginal: SOURCE_DESCRIPTION,
    buyer: { name: 'Stadt Beispiel', country: 'DE', city: null },
    country: 'DE',
    cpvCodes: ['45233120'],
    nutsCodes: [],
    estimatedValueCents: null,
    currency: null,
    publishedAt: '2026-12-01T00:00:00.000Z',
    deadlineAt: null,
    lots: [
      {
        id: 'LOT-1',
        title: 'Los 1',
        description: 'Asphaltierung',
        valueCents: null,
        currency: null,
      },
    ],
    tedUrl: 'https://ted.europa.eu/en/notice/-/detail/1-2026',
    documentUrls: [],
    ...overrides,
  };
}

function vector(seed: number): number[] {
  return Array.from({ length: DIMENSIONS }, (_, index) => (index === seed % DIMENSIONS ? 1 : 0));
}

describe('enrichment stages', () => {
  let db: WorkerClient;
  let dropDatabase: () => Promise<void>;
  let workerUrl: string;
  let redis: Redis;
  let prefix: string;
  let app: INestApplicationContext | undefined;

  const generate = vi.fn();
  const embedPassages = vi.fn((texts: readonly string[]) =>
    Promise.resolve(texts.map((_, index) => vector(index))),
  );
  const logger = { info: vi.fn(), warn: vi.fn() };
  const deps = (): EnrichDeps => ({
    db,
    llm: { gateway: { generate } as never },
    embedder: { embedPassages },
    logger,
  });

  beforeAll(async () => {
    const infra = getTestInfra();
    const database = await createIsolatedDatabase(infra);
    dropDatabase = database.drop;
    workerUrl = database.urlFor('app_worker');
    db = createWorkerClient(workerUrl);
    prefix = uniqueRedisPrefix();
    redis = new Redis(infra.redisUrl, { maxRetriesPerRequest: null });
  });

  afterEach(async () => {
    generate.mockReset();
    embedPassages.mockClear();
    await app?.close();
    app = undefined;
  });

  afterAll(async () => {
    redis.disconnect();
    await db.close();
    await dropDatabase();
  });

  async function ingest(overrides: Partial<NormalizedNotice> = {}, enqueueEnrichment = true) {
    const input = notice(overrides);
    const outcome = await db.transaction((tx) =>
      upsertNotice(tx, {
        notice: input,
        contentHash: contentHash(input),
        raw: {},
        enqueueEnrichment,
      }),
    );
    return { input, versionId: outcome.versionId, outcome };
  }

  const stateOf = async (versionId: string) =>
    (await db.db.tenderVersion.findUniqueOrThrow({ where: { id: versionId } })).pipelineState;
  const outboxRow = (jobKey: string) => db.db.outbox.findUnique({ where: { jobKey } });

  it('queues enrich.detect-translate when a version is created and not for an unchanged notice', async () => {
    const { input, versionId } = await ingest();
    const row = await outboxRow(detectTranslateJobKey(versionId));
    expect(row).toMatchObject({ queue: 'enrich', jobName: ENRICH_JOB_DETECT_TRANSLATE });

    const pendingBefore = await db.db.outbox.count();
    await db.transaction((tx) =>
      upsertNotice(tx, {
        notice: input,
        contentHash: contentHash(input),
        raw: {},
        enqueueEnrichment: true,
      }),
    );
    expect(await db.db.outbox.count()).toBe(pendingBefore);
  });

  it('queues the backlog of fetched versions once', async () => {
    const { versionId } = await ingest({}, false);
    expect(await outboxRow(detectTranslateJobKey(versionId))).toBeNull();

    await enqueueEnrichBacklog(db);

    expect(await outboxRow(detectTranslateJobKey(versionId))).not.toBeNull();
    const again = await enqueueEnrichBacklog(db);
    expect(again).toBe(0);
  });

  it('puts failed versions back at their retry entry point in the backlog', async () => {
    const { versionId } = await ingest({}, false);
    await db.db.tenderVersion.update({
      where: { id: versionId },
      data: { pipelineState: 'failed', failedStage: 'translate' },
    });

    await enqueueEnrichBacklog(db);

    expect(await stateOf(versionId)).toBe('fetched');
    expect(await outboxRow(detectTranslateJobKey(versionId))).not.toBeNull();
  });

  it('treats a lost race as skipped and never fails a healthy version', async () => {
    const { versionId } = await ingest();
    generate.mockResolvedValue({ data: TRANSLATED });
    await detectTranslate(deps(), versionId);
    await chunkEmbed(deps(), versionId);
    const spec = {
      stage: 'embed' as const,
      queue: 'embed' as const,
      failsFrom: 'translated' as const,
    };

    const outcome = await runEnrichJob(deps(), spec, { tenderVersionId: versionId }, 3, () =>
      Promise.reject(new Error('boom')),
    ).catch((error: unknown) => error);
    expect(outcome).toBeInstanceOf(Error);

    expect(await stateOf(versionId)).toBe('embedded');
  });

  it('does not queue enrichment when the flag is off', async () => {
    const { versionId } = await ingest({}, false);
    expect(await outboxRow(detectTranslateJobKey(versionId))).toBeNull();
  });

  it('translates a non-English notice in one background call and queues chunk-embed', async () => {
    const { versionId } = await ingest();
    generate.mockResolvedValue({ data: TRANSLATED });

    expect(await detectTranslate(deps(), versionId)).toBe('done');

    const version = await db.db.tenderVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(version).toMatchObject({ titleEn: 'Road works', pipelineState: 'translated' });
    expect(version.descriptionEn).toBe(TRANSLATED.descriptionEn);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0]?.[0]).toMatchObject({
      task: 'tender.translate',
      priority: 'background',
      workspaceId: null,
      cacheScope: 'global',
    });
    expect(await outboxRow(chunkEmbedJobKey(versionId))).toMatchObject({
      queue: 'embed',
      jobName: ENRICH_JOB_CHUNK_EMBED,
    });
  });

  it('skips the model for an English notice', async () => {
    const { versionId } = await ingest({ originalLanguage: 'en', titleOriginal: 'Road works' });

    await detectTranslate(deps(), versionId);

    expect(generate).not.toHaveBeenCalled();
    expect(await stateOf(versionId)).toBe('translated');
  });

  it('re-running translate is a no-op once the version moved on', async () => {
    const { versionId } = await ingest();
    generate.mockResolvedValue({ data: TRANSLATED });
    await detectTranslate(deps(), versionId);

    expect(await detectTranslate(deps(), versionId)).toBe('skipped');
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('rejects a translation that changes a number and fails the version after the last attempt', async () => {
    const { input, versionId } = await ingest();
    generate.mockResolvedValue({
      data: { ...TRANSLATED, descriptionEn: TRANSLATED.descriptionEn.replace('250,000', '25,000') },
    });
    const spec = {
      stage: 'translate' as const,
      queue: 'enrich' as const,
      failsFrom: 'fetched' as const,
    };

    await expect(
      runEnrichJob(deps(), spec, { tenderVersionId: versionId }, 1, () =>
        detectTranslate(deps(), versionId),
      ),
    ).rejects.toThrow(/changed numbers/);
    expect(await stateOf(versionId)).toBe('fetched');

    await expect(
      runEnrichJob(deps(), spec, { tenderVersionId: versionId }, 5, () =>
        detectTranslate(deps(), versionId),
      ),
    ).rejects.toThrow(/changed numbers/);

    const version = await db.db.tenderVersion.findUniqueOrThrow({ where: { id: versionId } });
    expect(version).toMatchObject({
      pipelineState: 'failed',
      failedStage: 'translate',
      titleEn: null,
    });
    const failure = await db.db.ingestFailure.findFirstOrThrow({
      where: { publicationNumber: input.publicationNumber, stage: 'translate' },
    });
    expect(failure.attempts).toBe(5);
  });

  it('lets QuotaDeferred through without recording a failure', async () => {
    const { input, versionId } = await ingest();
    generate.mockRejectedValue(new QuotaDeferred(30_000));
    const spec = {
      stage: 'translate' as const,
      queue: 'enrich' as const,
      failsFrom: 'fetched' as const,
    };

    await expect(
      runEnrichJob(deps(), spec, { tenderVersionId: versionId }, 5, () =>
        detectTranslate(deps(), versionId),
      ),
    ).rejects.toBeInstanceOf(QuotaDeferred);

    expect(await stateOf(versionId)).toBe('fetched');
    expect(
      await db.db.ingestFailure.count({ where: { publicationNumber: input.publicationNumber } }),
    ).toBe(0);
  });

  it('chunks, embeds and queues matching, and a second run does nothing', async () => {
    const { versionId } = await ingest();
    generate.mockResolvedValue({ data: TRANSLATED });
    await detectTranslate(deps(), versionId);

    expect(await chunkEmbed(deps(), versionId)).toBe('done');

    const version = await db.db.tenderVersion.findUniqueOrThrow({ where: { id: versionId } });
    const document = versionDocument(version);
    const chunks = await db.db.tenderChunk.findMany({
      where: { tenderVersionId: versionId },
      orderBy: { ord: 'asc' },
    });
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) {
      expect(document.text.slice(chunk.charStart, chunk.charEnd)).toBe(chunk.content);
    }
    const embeddedRows = await db.db.$queryRaw<Array<{ embedded: bigint }>>`
      select count(*) as embedded from tender_chunks
      where tender_version_id = ${versionId}::uuid and embedding is not null`;
    expect(Number(embeddedRows[0]?.embedded)).toBe(chunks.length);
    expect(version.pipelineState).toBe('embedded');
    expect(await outboxRow(matchTenderJobKey(versionId))).toMatchObject({
      queue: 'match',
      jobName: MATCH_JOB_TENDER_AGAINST_PROFILES,
    });

    expect(await chunkEmbed(deps(), versionId)).toBe('skipped');
    expect(embedPassages).toHaveBeenCalledTimes(1);
  });

  describe('lazy summaries', () => {
    const summary = {
      whatTheyWant: 'Road construction',
      scope: ['12 km'],
      duration: null,
      keyDates: [],
      awardCriteria: [],
      eligibility: [],
    };

    async function embeddedVersion(): Promise<string> {
      const { versionId } = await ingest({ originalLanguage: 'en', titleOriginal: 'Road works' });
      await detectTranslate(deps(), versionId);
      await chunkEmbed(deps(), versionId);
      return versionId;
    }

    it('leaves the summary pending until it is requested', async () => {
      const versionId = await embeddedVersion();

      const version = await db.db.tenderVersion.findUniqueOrThrow({ where: { id: versionId } });
      expect(version.summary).toBeNull();
      expect(generate).not.toHaveBeenCalled();

      const queued = await db.transaction((tx) => requestSummary(tx, versionId));
      expect(queued).toBe(true);
      expect(await outboxRow(summarizeJobKey(versionId))).toMatchObject({
        queue: 'enrich',
        jobName: ENRICH_JOB_SUMMARIZE_EXTRACT,
      });
    });

    it('stores the summary, drops a fabricated quote and moves to summarized', async () => {
      const versionId = await embeddedVersion();
      generate.mockImplementation(({ task }: { task: string }) =>
        Promise.resolve({
          data:
            task === 'tender.summarize'
              ? summary
              : {
                  requirements: [
                    {
                      id: 'r1',
                      text: 'Asphalt work',
                      category: 'technical',
                      mandatory: true,
                      quote: 'asphaltierung',
                    },
                    {
                      id: 'r2',
                      text: 'Invented',
                      category: 'other',
                      mandatory: true,
                      quote: 'a quote that is not there',
                    },
                  ],
                },
        }),
      );

      expect(await summarizeExtract(deps(), versionId)).toBe('done');

      const version = await db.db.tenderVersion.findUniqueOrThrow({ where: { id: versionId } });
      expect(version.pipelineState).toBe('summarized');
      expect(version.summary).toEqual(summary);
      expect((version.requirements as Array<{ id: string }>).map((item) => item.id)).toEqual([
        'r1',
      ]);
      expect(generate).toHaveBeenCalledTimes(2);

      expect(await summarizeExtract(deps(), versionId)).toBe('skipped');
      expect(generate).toHaveBeenCalledTimes(2);
    });
  });

  it('defers a job to the delayed set when the gateway reports QuotaDeferred', async () => {
    const { input, versionId } = await ingest();
    generate.mockRejectedValue(new QuotaDeferred(60_000));
    const env = loadEnv({
      NODE_ENV: 'test',
      REDIS_URL: getTestInfra().redisUrl,
      QUEUE_PREFIX: prefix,
      METRICS_PORT: '0',
      LOG_LEVEL: 'silent',
      DATABASE_URL_WORKER: workerUrl,
      ENRICH_ENABLED: 'true',
    });
    app = await createWorkerApp(env, createLogger({ level: 'silent' }), [
      { provide: ENRICH_DEPS, useValue: deps() },
    ]);
    const queue = new Queue('enrich', { connection: redis, prefix });

    try {
      const job = await eventually(
        () => queue.getJob(detectTranslateJobKey(versionId)),
        (found) => found !== undefined,
        15_000,
      );
      const state = await eventually(
        () => job?.getState(),
        (value) => value === 'delayed',
        15_000,
      );
      expect(state).toBe('delayed');
      expect(job?.attemptsMade).toBe(0);
      expect(await stateOf(versionId)).toBe('fetched');
      expect(
        await db.db.ingestFailure.count({ where: { publicationNumber: input.publicationNumber } }),
      ).toBe(0);
    } finally {
      await queue.close();
    }
  });
});
