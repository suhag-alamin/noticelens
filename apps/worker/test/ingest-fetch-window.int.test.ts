import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra } from '@noticelens/db/test';
import {
  INGEST_SOURCE_TED,
  MAX_FAILURE_ATTEMPTS,
  upsertNoticePayloadSchema,
} from '@noticelens/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdvisoryLockAcquirer } from '../src/ingest/advisory-lock.js';
import { FetchWindowService, type FetchWindowResult } from '../src/ingest/fetch-window.service.js';
import { processUpsertNotice } from '../src/ingest/upsert-notice.job.js';
import { TedClient } from '../src/ingest/ted.client.js';
import {
  allNotices,
  createFixtureFetch,
  loadWindowPages,
  withNotice,
  type FixtureFetchOptions,
} from './ted-fixtures.js';

const quiet = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  debug: () => undefined,
  child: () => quiet,
} as never;

const NOW = new Date('2026-12-03T10:07:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const SCOPE = { cpvPrefixes: ['72'], countries: ['DE', 'AT', 'NL'] };

describe('ingest.fetch-window', () => {
  let db: WorkerClient;
  let dropDatabase: () => Promise<void>;
  let urlForWorker: string;

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    urlForWorker = database.urlFor('app_worker');
    db = createWorkerClient(urlForWorker);
  });

  afterAll(async () => {
    await db.close();
    await dropDatabase();
  });

  beforeEach(async () => {
    await db.db.ingestFailure.deleteMany();
    await db.db.ingestRun.deleteMany();
    await db.db.outbox.deleteMany();
    await db.db.tender.deleteMany();
    await db.db.ingestSource.deleteMany();
    await db.db.ingestSource.create({
      data: { code: INGEST_SOURCE_TED, scope: SCOPE, lastSuccessPublishedAt: null },
    });
  });

  function service(fixture: FixtureFetchOptions = {}, now: Date = NOW) {
    const fetch = createFixtureFetch(fixture);
    const ted = new TedClient({
      safeFetch: fetch.safeFetch,
      url: 'https://api.ted.europa.eu/v3/notices/search',
      ratePerSec: 1000,
      maxRetries: 0,
      sleep: async () => undefined,
    });
    const fetchWindow = new FetchWindowService({
      db,
      ted,
      acquireLock: createAdvisoryLockAcquirer(urlForWorker),
      logger: quiet,
      now: () => now,
      initialLookbackDays: 3,
    });
    return { fetchWindow, queries: fetch.queries };
  }

  async function drainOutbox(): Promise<number> {
    const rows = await db.db.outbox.findMany({
      where: { status: 'pending' },
      orderBy: { id: 'asc' },
    });
    for (const row of rows) {
      const payload = upsertNoticePayloadSchema.parse(row.payload);
      await processUpsertNotice(db, payload, 1);
      await db.db.outbox.update({
        where: { id: row.id },
        data: { status: 'sent', sentAt: new Date() },
      });
    }
    return rows.length;
  }

  const scheduled = {
    jobKey: 'ingest.fetch-window.scheduled.2026120310',
    kind: 'scheduled' as const,
  };
  const expectRan = (result: FetchWindowResult) => {
    if (result.status === 'skipped') throw new Error('run was skipped');
    return result;
  };
  const distinctCount = () =>
    new Set(allNotices().map((notice) => String(notice['publication-number']))).size;

  describe('FR-ING-02 idempotency', () => {
    it('replaying the same 3 day fixtures twice gives no duplicates and counts everything unchanged', async () => {
      const total = distinctCount();

      const first = expectRan(await service().fetchWindow.run(scheduled));
      await drainOutbox();
      const afterFirst = {
        tenders: await db.db.tender.count(),
        versions: await db.db.tenderVersion.count(),
      };
      const second = expectRan(await service().fetchWindow.run(scheduled));
      const drained = await drainOutbox();

      expect(first).toMatchObject({
        status: 'succeeded',
        createdNew: total,
        versioned: 0,
        unchanged: 0,
        failed: 0,
      });
      expect(second).toMatchObject({
        status: 'succeeded',
        createdNew: 0,
        versioned: 0,
        unchanged: total,
        failed: 0,
      });
      expect(drained).toBe(0);
      expect(afterFirst).toEqual({ tenders: total, versions: total });
      expect({
        tenders: await db.db.tender.count(),
        versions: await db.db.tenderVersion.count(),
      }).toEqual(afterFirst);
    });

    it('creates exactly one new version when one notice is modified', async () => {
      await service().fetchWindow.run(scheduled);
      await drainOutbox();
      const target = String(allNotices()[0]?.['publication-number']);
      const modified = withNotice(loadWindowPages(), target, (notice) => ({
        ...notice,
        'title-proc': { eng: 'A corrected title for this notice' },
      }));

      const result = expectRan(await service({ pages: modified }).fetchWindow.run(scheduled));
      await drainOutbox();

      const versions = await db.db.tenderVersion.findMany({
        where: { tender: { tedPublicationNumber: target } },
      });
      expect(result).toMatchObject({ createdNew: 0, versioned: 1, unchanged: distinctCount() - 1 });
      expect(versions).toHaveLength(2);
      expect(versions.filter((version) => version.isCurrent)).toHaveLength(1);
      expect(await db.db.tenderVersion.count()).toBe(distinctCount() + 1);
    });

    it('re-applies an earlier content when TED reverts a notice to a hash that was already ingested', async () => {
      await service().fetchWindow.run(scheduled);
      await drainOutbox();
      const target = String(allNotices()[0]?.['publication-number']);
      const changed = withNotice(loadWindowPages(), target, (notice) => ({
        ...notice,
        'title-proc': { eng: 'A different title' },
      }));
      await service({ pages: changed }).fetchWindow.run(scheduled);
      await drainOutbox();

      const reverted = expectRan(await service().fetchWindow.run(scheduled));
      await drainOutbox();

      const versions = await db.db.tenderVersion.findMany({
        where: { tender: { tedPublicationNumber: target } },
      });
      const original = allNotices()[0]?.['title-proc'];
      expect(reverted.versioned).toBe(1);
      expect(versions).toHaveLength(2);
      expect(versions.filter((version) => version.isCurrent)).toHaveLength(1);
      expect(versions.find((version) => version.isCurrent)?.titleOriginal).toBe(
        Object.values(original as Record<string, string>)[0],
      );
    });

    it('does not enqueue the same notice twice before it has been processed', async () => {
      await service().fetchWindow.run(scheduled);
      const pending = await db.db.outbox.count();

      const second = expectRan(await service().fetchWindow.run(scheduled));

      expect(await db.db.outbox.count()).toBe(pending);
      expect(second.createdNew).toBe(0);
      expect(second.unchanged).toBe(distinctCount());
    });

    it('writes outbox rows keyed by publication number and content hash', async () => {
      await service().fetchWindow.run(scheduled);

      const rows = await db.db.outbox.findMany({ take: 3 });
      for (const row of rows) {
        const payload = upsertNoticePayloadSchema.parse(row.payload);
        expect(row.queue).toBe('ingest');
        expect(row.jobName).toBe('ingest.upsert-notice');
        expect(row.jobKey).toBe(
          `ingest.upsert.${payload.notice.publicationNumber}.${payload.contentHash}`,
        );
      }
    });
  });

  describe('FR-ING-01 windows, lock and watermark', () => {
    it('queries from the watermark minus 2 days to now and advances the watermark on success', async () => {
      const watermark = new Date('2026-12-01T06:00:00Z');
      await db.db.ingestSource.update({
        where: { code: INGEST_SOURCE_TED },
        data: { lastSuccessPublishedAt: watermark },
      });
      const { fetchWindow, queries } = service();

      const result = expectRan(await fetchWindow.run(scheduled));

      expect(queries[0]).toContain('publication-date>=20261129');
      expect(queries[0]).toContain('publication-date<=20261203');
      expect(result.status).toBe('succeeded');
      const source = await db.db.ingestSource.findUniqueOrThrow({
        where: { code: INGEST_SOURCE_TED },
      });
      expect(source.lastSuccessPublishedAt?.toISOString()).toBe(NOW.toISOString());
    });

    it('looks back the configured number of days on the very first run', async () => {
      const { fetchWindow } = service();

      await fetchWindow.run(scheduled);

      const run = await db.db.ingestRun.findFirstOrThrow();
      expect(run.windowFrom.getTime()).toBe(NOW.getTime() - 5 * DAY_MS);
      expect(run.windowTo.toISOString()).toBe(NOW.toISOString());
      expect(run.kind).toBe('scheduled');
      expect(run.startedAt).not.toBeNull();
      expect(run.finishedAt).not.toBeNull();
    });

    it('lets only one of two concurrent runs proceed', async () => {
      const results = await Promise.all([
        service({ delayMs: 40 }).fetchWindow.run(scheduled),
        service({ delayMs: 40 }).fetchWindow.run(scheduled),
      ]);

      expect(results.map((result) => result.status).sort()).toEqual(['skipped', 'succeeded']);
      expect(await db.db.ingestRun.count()).toBe(1);
    });

    it('leaves the watermark unchanged and records the error when a run fails', async () => {
      const watermark = new Date('2026-12-01T06:00:00Z');
      await db.db.ingestSource.update({
        where: { code: INGEST_SOURCE_TED },
        data: { lastSuccessPublishedAt: watermark },
      });

      const result = expectRan(await service({ failOnRequest: 3 }).fetchWindow.run(scheduled));

      const run = await db.db.ingestRun.findFirstOrThrow();
      const source = await db.db.ingestSource.findUniqueOrThrow({
        where: { code: INGEST_SOURCE_TED },
      });
      expect(result.status).toBe('failed');
      expect(run.status).toBe('failed');
      expect(run.error).toContain('500');
      expect(source.lastSuccessPublishedAt?.toISOString()).toBe(watermark.toISOString());
    });

    it('keeps the pages already committed by a failed run and lets the next run finish the job', async () => {
      await service({ failOnRequest: 3 }).fetchWindow.run(scheduled);
      const committed = await db.db.outbox.count();
      await drainOutbox();

      const retry = expectRan(await service().fetchWindow.run(scheduled));
      await drainOutbox();

      expect(committed).toBeGreaterThan(0);
      expect(retry.status).toBe('succeeded');
      expect(retry.unchanged).toBe(committed);
      expect(await db.db.tender.count()).toBe(distinctCount());
    });

    it('marks runs left running by a dead worker as failed before starting', async () => {
      const stale = await db.db.ingestRun.create({
        data: {
          sourceCode: INGEST_SOURCE_TED,
          kind: 'scheduled',
          windowFrom: NOW,
          windowTo: NOW,
          status: 'running',
          startedAt: NOW,
        },
      });

      await service().fetchWindow.run(scheduled);

      const row = await db.db.ingestRun.findUniqueOrThrow({ where: { id: stale.id } });
      expect(row.status).toBe('failed');
      expect(row.error).toContain('abandoned');
    });

    it('runs a backfill for its own window without touching the watermark', async () => {
      const { fetchWindow, queries } = service();

      const result = expectRan(
        await fetchWindow.run({
          jobKey: 'ingest.fetch-window.backfill.20261110',
          kind: 'backfill',
          windowFrom: '2026-11-10T00:00:00.000Z',
          windowTo: '2026-11-10T23:59:59.000Z',
        }),
      );

      const run = await db.db.ingestRun.findFirstOrThrow();
      const source = await db.db.ingestSource.findUniqueOrThrow({
        where: { code: INGEST_SOURCE_TED },
      });
      expect(result.status).toBe('succeeded');
      expect(run.kind).toBe('backfill');
      expect(queries[0]).toContain('publication-date>=20261110');
      expect(queries[0]).toContain('publication-date<=20261110');
      expect(source.lastSuccessPublishedAt).toBeNull();
    });

    it('skips quietly when the source is disabled', async () => {
      await db.db.ingestSource.update({
        where: { code: INGEST_SOURCE_TED },
        data: { enabled: false },
      });

      const result = await service().fetchWindow.run(scheduled);

      expect(result.status).toBe('skipped');
      expect(await db.db.ingestRun.count()).toBe(0);
    });
  });

  describe('FR-ING-06 failure isolation', () => {
    const malformed = (pages = loadWindowPages()) => {
      const target = String(pages[0]?.notices[0]?.['publication-number']);
      return {
        target,
        pages: withNotice(pages, target, (notice) => ({
          ...notice,
          'title-proc': undefined,
          'notice-title': undefined,
          'title-lot': undefined,
        })),
      };
    };

    it('isolates a malformed notice: the rest is processed and the run is partial', async () => {
      const { target, pages } = malformed();

      const result = expectRan(await service({ pages }).fetchWindow.run(scheduled));
      await drainOutbox();

      const failure = await db.db.ingestFailure.findFirstOrThrow();
      expect(result).toMatchObject({
        status: 'partial',
        failed: 1,
        createdNew: distinctCount() - 1,
      });
      expect(failure).toMatchObject({
        publicationNumber: target,
        stage: 'normalize',
        attempts: 1,
        deadLettered: false,
      });
      expect(failure.error).toContain('titleOriginal');
      expect(await db.db.tender.count()).toBe(distinctCount() - 1);
      const source = await db.db.ingestSource.findUniqueOrThrow({
        where: { code: INGEST_SOURCE_TED },
      });
      expect(source.lastSuccessPublishedAt?.toISOString()).toBe(NOW.toISOString());
    });

    it(`dead letters a notice that keeps failing after ${MAX_FAILURE_ATTEMPTS} attempts`, async () => {
      const { pages } = malformed();

      for (let attempt = 1; attempt <= MAX_FAILURE_ATTEMPTS; attempt += 1) {
        await service({ pages }).fetchWindow.run(scheduled);
        const failures = await db.db.ingestFailure.findMany();
        expect(failures).toHaveLength(1);
        expect(failures[0]?.attempts).toBe(attempt);
        expect(failures[0]?.deadLettered).toBe(attempt >= MAX_FAILURE_ATTEMPTS);
      }
    });

    it('resolves the failure once the notice becomes valid and is ingested', async () => {
      const { target, pages } = malformed();
      await service({ pages }).fetchWindow.run(scheduled);

      await service().fetchWindow.run(scheduled);
      await drainOutbox();

      const failure = await db.db.ingestFailure.findFirstOrThrow({
        where: { publicationNumber: target },
      });
      expect(failure.resolvedAt).not.toBeNull();
      expect(await db.db.tender.count({ where: { tedPublicationNumber: target } })).toBe(1);
    });

    it('isolates raw entries that have no publication number', async () => {
      const pages = loadWindowPages();
      const broken = pages.map((page, index) =>
        index === 0 ? { ...page, notices: [{ junk: true }, ...page.notices] } : page,
      );

      const result = expectRan(await service({ pages: broken }).fetchWindow.run(scheduled));

      const failure = await db.db.ingestFailure.findFirstOrThrow();
      expect(result.failed).toBe(1);
      expect(failure.publicationNumber).toBeNull();
      expect(failure.stage).toBe('normalize');
    });
  });
});
