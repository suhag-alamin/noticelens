import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import {
  createIsolatedDatabase,
  createSharedTenderData,
  getTestInfra,
  uniqueRedisPrefix,
  insertRow,
  seedWorkspaceWithData,
  tenantValues,
  type WorkspaceRefs,
} from '@noticelens/db/test';
import { LlmOutputInvalid, LlmUnavailable } from '@noticelens/llm';
import {
  MATCH_JOB_PROFILE_AGAINST_TENDERS,
  PROFILE_EXTRACT_JOB,
  matchProfileJobKey,
  profileExtractJobKey,
  type JobEventDto,
  type ProfileExtraction,
} from '@noticelens/shared';
import { Queue, UnrecoverableError } from 'bullmq';
import { Redis } from 'ioredis';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkerApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import { createLogger } from '../src/logger/logger';
import type { ProfileDeps } from '../src/profile/deps';
import { embedProfileVersion } from '../src/profile/embed-profile';
import { runExtractJob } from '../src/profile/extract-profile';
import { PROFILE_DEPS } from '../src/tokens';
import { eventually } from './support';

const FIXTURES = join(import.meta.dirname, 'fixtures/profile');
const DIMENSIONS = 384;
const SHA = 'a'.repeat(64);

const extraction: ProfileExtraction = {
  summary: 'Northwind builds accessible public sector web platforms.',
  services: ['Web development'],
  sectors: ['Public administration'],
  technologies: ['TypeScript'],
  certifications: ['ISO 27001'],
  pastClients: ['City of Lyon'],
  typicalContractValue: { min: 50_000, max: 500_000, currency: 'EUR' },
  countries: ['DE'],
  languages: ['en'],
  suggestedCpv: ['72212000'],
};

const profileFields = {
  summary: 'Northwind builds accessible public sector web platforms.',
  services: ['Web development'],
  sectors: [],
  technologies: [],
  certifications: [],
  pastClients: [],
};
const profilePreferences = {
  countries: ['DE'],
  languages: ['en'],
  valueMinEur: 0,
  valueMaxEur: 100,
  cpvCodes: ['72212000'],
};

function oneHot(): number[] {
  return Array.from({ length: DIMENSIONS }, (_, index) => (index === 0 ? 1 : 0));
}

describe('FR-PRF profile jobs', () => {
  let db: WorkerClient;
  let admin: pg.Client;
  let dropDatabase: () => Promise<void>;
  let workerUrl: string;
  let refs: WorkspaceRefs;
  let otherWorkspaceId: string;
  let pdfFileId: string;
  let bigPdfFileId: string;
  let foreignFileId: string;

  const generate = vi.fn();
  const embedQuery = vi.fn<(text: string) => Promise<number[]>>(() => Promise.resolve(oneHot()));
  const published: JobEventDto[] = [];
  const objects = new Map<string, Buffer>();
  const logger = { info: vi.fn(), warn: vi.fn() };

  const deps = (): ProfileDeps => ({
    db,
    llm: { gateway: { generate } as never },
    embedder: { embedQuery },
    storage: {
      get: (key) => {
        const body = objects.get(key);
        return body ? Promise.resolve(body) : Promise.reject(new Error('missing object'));
      },
    },
    events: {
      publish: (event) => {
        if (event.type === 'job') published.push(event);
        return Promise.resolve();
      },
    },
    logger,
  });

  async function addFile(workspace: WorkspaceRefs, name: string, key: string): Promise<string> {
    objects.set(key, readFileSync(join(FIXTURES, name)));
    const row = await insertRow(admin, 'files', {
      ...tenantValues.files(workspace),
      storage_key: key,
    });
    return String(row['id']);
  }

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    workerUrl = database.urlFor('app_worker');
    db = createWorkerClient(workerUrl);
    admin = new pg.Client({ connectionString: database.url });
    await admin.connect();
    const shared = await createSharedTenderData(admin);
    refs = await seedWorkspaceWithData(admin, shared);
    const other = await seedWorkspaceWithData(admin, shared);
    otherWorkspaceId = other.workspaceId;
    pdfFileId = await addFile(refs, 'capability.pdf', 'ws/capability.pdf');
    bigPdfFileId = await addFile(refs, 'fifty-one-pages.pdf', 'ws/big.pdf');
    foreignFileId = await addFile(other, 'capability.pdf', 'other/capability.pdf');
    await admin.query('update profile_versions set fields = $1::jsonb, preferences = $2::jsonb, embedding = null where id = $3', [
      JSON.stringify(profileFields),
      JSON.stringify(profilePreferences),
      refs.profileVersionId,
    ]);
    await admin.query("update tender_versions set is_current = true, deadline_at = now() + interval '30 days'");
  });

  beforeEach(() => {
    generate.mockReset();
    embedQuery.mockClear();
    published.length = 0;
  });

  afterAll(async () => {
    await admin.end();
    await db.close();
    await dropDatabase();
  });

  function payload(fileId: string | null, text: string | null = null, workspaceId = refs.workspaceId) {
    return {
      jobKey: profileExtractJobKey(workspaceId, SHA),
      workspaceId,
      userId: refs.userId,
      fileId,
      text,
    };
  }

  describe('extract', () => {
    it('reads the uploaded PDF, calls the gateway inside a document block and publishes the result', async () => {
      generate.mockResolvedValue({ data: extraction });

      const result = await runExtractJob(deps(), payload(pdfFileId), 0);

      expect(result).toEqual(extraction);
      const request = generate.mock.calls[0]?.[0] as {
        task: string;
        cacheScope: string;
        workspaceId: string;
        input: { documents: { id: string; text: string }[] };
      };
      expect(request.task).toBe('profile.extract');
      expect(request.cacheScope).toBe('workspace');
      expect(request.workspaceId).toBe(refs.workspaceId);
      expect(request.input.documents[0]?.id).toBe('capability');
      expect(request.input.documents[0]?.text).toContain('Northwind Digital GmbH');
      expect(published).toHaveLength(1);
      expect(published[0]?.job).toMatchObject({ status: 'completed', result: extraction });
    });

    it('accepts pasted text without touching storage', async () => {
      generate.mockResolvedValue({ data: extraction });
      const text = 'We build websites for municipalities across Germany. '.repeat(3);

      await runExtractJob(deps(), payload(null, text), 0);

      const request = generate.mock.calls[0]?.[0] as { input: { documents: { text: string }[] } };
      expect(request.input.documents[0]?.text).toBe(text);
    });

    it('fails permanently when the document exceeds the page limit', async () => {
      await expect(runExtractJob(deps(), payload(bigPdfFileId), 0)).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
      expect(generate).not.toHaveBeenCalled();
      expect(published[0]?.job).toMatchObject({
        status: 'failed',
        error: { code: 'TOO_MANY_PAGES' },
      });
    });

    it('cannot read a file that belongs to another workspace', async () => {
      await expect(runExtractJob(deps(), payload(foreignFileId), 0)).rejects.toThrow(
        'FILE_NOT_FOUND',
      );
      expect(generate).not.toHaveBeenCalled();
    });

    it('does not retry invalid model output and reports a manual fallback', async () => {
      generate.mockRejectedValue(new LlmOutputInvalid('profile.extract', 'bad json'));

      await expect(runExtractJob(deps(), payload(pdfFileId), 0)).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
      expect(published[0]?.job.error?.code).toBe('EXTRACTION_FAILED');
    });

    it('retries when the model is unavailable and only reports failure on the last attempt', async () => {
      generate.mockRejectedValue(new LlmUnavailable());

      await expect(runExtractJob(deps(), payload(pdfFileId), 0)).rejects.toThrow('LLM_UNAVAILABLE');
      expect(published).toHaveLength(0);

      await expect(runExtractJob(deps(), payload(pdfFileId), 2)).rejects.toThrow('LLM_UNAVAILABLE');
      expect(published[0]?.job).toMatchObject({ status: 'failed', error: { code: 'LLM_UNAVAILABLE' } });
    });
  });

  describe('embed', () => {
    const embedPayload = () => ({
      jobKey: `profile.embed.${refs.profileVersionId}`,
      workspaceId: refs.workspaceId,
      userId: refs.userId,
      profileVersionId: refs.profileVersionId,
    });

    it('embeds the canonical text with the query prefix path and enqueues one profile match job', async () => {
      const result = await embedProfileVersion(deps(), embedPayload());

      expect(result).toBe('embedded');
      const text = embedQuery.mock.calls[0]?.[0] ?? '';
      expect(text).toContain('Northwind builds');
      expect(text).toContain('Web development');
      const stored = await admin.query<{ has: boolean }>(
        'select embedding is not null as has from profile_versions where id = $1',
        [refs.profileVersionId],
      );
      expect(stored.rows[0]?.has).toBe(true);

      const jobs = await admin.query<{ job_key: string; payload: { profileVersionId: string; workspaceId: string } }>(
        'select job_key, payload from outbox where job_name = $1',
        [MATCH_JOB_PROFILE_AGAINST_TENDERS],
      );
      expect(jobs.rows).toHaveLength(1);
      expect(jobs.rows[0]?.job_key).toBe(matchProfileJobKey(refs.profileVersionId));
      expect(jobs.rows[0]?.payload).toMatchObject({
        profileVersionId: refs.profileVersionId,
        workspaceId: refs.workspaceId,
      });
    });

    it('is idempotent when the job runs twice', async () => {
      await embedProfileVersion(deps(), embedPayload());
      const before = await admin.query('select 1 from outbox where job_name = $1', [MATCH_JOB_PROFILE_AGAINST_TENDERS]);
      await embedProfileVersion(deps(), embedPayload());
      const after = await admin.query('select 1 from outbox where job_name = $1', [MATCH_JOB_PROFILE_AGAINST_TENDERS]);
      expect(after.rowCount).toBe(before.rowCount);
    });

    it('does not enqueue matching for a version that is no longer current', async () => {
      await admin.query("delete from outbox where job_name = $1", [MATCH_JOB_PROFILE_AGAINST_TENDERS]);
      await admin.query('update company_profiles set current_version_id = null where id = $1', [refs.profileId]);

      await embedProfileVersion(deps(), embedPayload());

      const rows = await admin.query('select 1 from outbox where job_name = $1', [MATCH_JOB_PROFILE_AGAINST_TENDERS]);
      expect(rows.rowCount).toBe(0);
      await admin.query('update company_profiles set current_version_id = $1 where id = $2', [refs.profileVersionId, refs.profileId]);
    });

    it('skips a version that does not exist in the workspace', async () => {
      const result = await embedProfileVersion(deps(), {
        ...embedPayload(),
        workspaceId: otherWorkspaceId,
      });
      expect(result).toBe('skipped');
    });
  });

  describe('queue processing', () => {
    let app: INestApplicationContext | undefined;
    let redis: Redis;
    let queue: Queue;

    afterAll(async () => {
      await queue?.close();
      redis?.disconnect();
      await app?.close();
    });

    async function boot(): Promise<void> {
      const infra = getTestInfra();
      const prefix = uniqueRedisPrefix();
      redis = new Redis(infra.redisUrl, { maxRetriesPerRequest: null });
      queue = new Queue('profile', { connection: redis, prefix });
      const env = loadEnv({
        NODE_ENV: 'test',
        REDIS_URL: infra.redisUrl,
        QUEUE_PREFIX: prefix,
        METRICS_PORT: '0',
        LOG_LEVEL: 'silent',
        DATABASE_URL_WORKER: workerUrl,
        PROFILES_ENABLED: 'true',
        S3_ENDPOINT: 'http://localhost:9000',
        S3_BUCKET: 'test',
        S3_ACCESS_KEY: 'test',
        S3_SECRET_KEY: 'test-secret',
      });
      app = await createWorkerApp(env, createLogger({ level: 'silent' }), [
        { provide: PROFILE_DEPS, useValue: deps() },
      ]);
    }

    it('stores the extraction on the job and reports permanent failures in a parseable reason', async () => {
      await boot();
      generate.mockResolvedValue({ data: extraction });

      const okPayload = payload(pdfFileId);
      await queue.add(PROFILE_EXTRACT_JOB, okPayload, { jobId: okPayload.jobKey });
      const completed = await eventually(
        async () => (await queue.getJob(okPayload.jobKey))?.getState(),
        (state) => state === 'completed',
        15_000,
      );
      expect(completed).toBe('completed');
      expect((await queue.getJob(okPayload.jobKey))?.returnvalue).toEqual(extraction);

      const badPayload = { ...payload(bigPdfFileId), jobKey: profileExtractJobKey(refs.workspaceId, 'b'.repeat(64)) };
      await queue.add(PROFILE_EXTRACT_JOB, badPayload, { jobId: badPayload.jobKey });
      await eventually(
        async () => (await queue.getJob(badPayload.jobKey))?.getState(),
        (state) => state === 'failed',
        15_000,
      );
      const failedJob = await queue.getJob(badPayload.jobKey);
      expect(failedJob?.failedReason).toMatch(/^TOO_MANY_PAGES: /);
      expect(failedJob?.attemptsMade).toBe(1);
    });
  });
});
