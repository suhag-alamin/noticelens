import type { INestApplicationContext } from '@nestjs/common';
import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { INGEST_JOB_FETCH_WINDOW, INGEST_SOURCE_TED } from '@noticelens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import { createAdvisoryLockAcquirer } from '../src/ingest/advisory-lock.js';
import { FetchWindowService } from '../src/ingest/fetch-window.service.js';
import {
  INGEST_CRON_PATTERN,
  INGEST_SCHEDULER_ID,
} from '../src/ingest/ingest-scheduler.service.js';
import { TedClient } from '../src/ingest/ted.client.js';
import { createLogger } from '../src/logger/logger';
import { TED_CLIENT } from '../src/tokens';
import { allNotices, createFixtureFetch } from './ted-fixtures.js';
import { eventually } from './support';

const SCOPE = { cpvPrefixes: ['72'], countries: ['DE', 'AT', 'NL'] };
const quiet = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  debug: () => undefined,
  child: () => quiet,
} as never;

function fixtureTed(): TedClient {
  return new TedClient({
    safeFetch: createFixtureFetch().safeFetch,
    url: 'https://api.ted.europa.eu/v3/notices/search',
    ratePerSec: 1000,
    sleep: async () => undefined,
  });
}

describe('ingestion pipeline in the worker', () => {
  let db: WorkerClient;
  let dropDatabase: () => Promise<void>;
  let workerUrl: string;
  let prefix: string;
  let redis: Redis;
  let queue: Queue;
  let app: INestApplicationContext | undefined;
  const total = new Set(allNotices().map((notice) => String(notice['publication-number']))).size;

  beforeAll(async () => {
    const infra = getTestInfra();
    const database = await createIsolatedDatabase(infra);
    dropDatabase = database.drop;
    workerUrl = database.urlFor('app_worker');
    db = createWorkerClient(workerUrl);
    prefix = uniqueRedisPrefix();
    redis = new Redis(infra.redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue('ingest', { connection: redis, prefix });
    await db.db.ingestSource.create({ data: { code: INGEST_SOURCE_TED, scope: SCOPE } });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  afterAll(async () => {
    await queue.close();
    redis.disconnect();
    await db.close();
    await dropDatabase();
  });

  async function boot(): Promise<INestApplicationContext> {
    const env = loadEnv({
      NODE_ENV: 'test',
      REDIS_URL: getTestInfra().redisUrl,
      QUEUE_PREFIX: prefix,
      METRICS_PORT: '0',
      LOG_LEVEL: 'silent',
      DATABASE_URL_WORKER: workerUrl,
      INGEST_ENABLED: 'true',
    });
    app = await createWorkerApp(env, createLogger({ level: 'silent' }), [
      { provide: TED_CLIENT, useValue: fixtureTed() },
    ]);
    return app;
  }

  it('recovers notices committed to the outbox before the relay ever ran (crash between commit and enqueue)', async () => {
    const service = new FetchWindowService({
      db,
      ted: fixtureTed(),
      acquireLock: createAdvisoryLockAcquirer(workerUrl),
      logger: quiet,
      initialLookbackDays: 3,
    });
    const run = await service.run({
      jobKey: 'ingest.fetch-window.scheduled.pipeline',
      kind: 'scheduled',
    });
    expect(run.status).toBe('succeeded');
    expect(await db.db.outbox.count({ where: { status: 'pending' } })).toBe(total);
    expect(await db.db.tender.count()).toBe(0);

    await boot();

    await eventually(
      () => db.db.tender.count(),
      (count) => count === total,
      30_000,
    );
    await eventually(
      () => db.db.outbox.count({ where: { status: 'pending' } }),
      (pending) => pending === 0,
    );
    expect(await db.db.tenderVersion.count()).toBe(total);
    expect(await db.db.tenderVersion.count({ where: { isCurrent: true } })).toBe(total);
  });

  it('registers the hourly scheduler at minute 7 UTC', async () => {
    await boot();

    const schedulers = await eventually(
      () => queue.getJobSchedulers(),
      (list) => list.some((item) => item.key === INGEST_SCHEDULER_ID),
    );

    const scheduler = schedulers.find((item) => item.key === INGEST_SCHEDULER_ID);
    expect(scheduler?.pattern).toBe(INGEST_CRON_PATTERN);
    expect(scheduler?.tz).toBe('UTC');
    expect(scheduler?.name).toBe(INGEST_JOB_FETCH_WINDOW);
  });

  it('runs a fetch-window job through the queue and finds everything already ingested', async () => {
    await boot();

    await queue.add(
      INGEST_JOB_FETCH_WINDOW,
      { jobKey: 'ingest.fetch-window.scheduled.queued', kind: 'scheduled' },
      { jobId: 'ingest.fetch-window.scheduled.queued' },
    );

    const runs = await eventually(
      () =>
        db.db.ingestRun.findMany({
          where: { status: { not: 'running' } },
          orderBy: { startedAt: 'asc' },
        }),
      (rows) => rows.length >= 2,
      30_000,
    );
    const latest = runs.at(-1);
    expect(latest).toMatchObject({
      status: 'succeeded',
      createdNew: 0,
      versioned: 0,
      unchanged: total,
      failed: 0,
    });
    expect(await db.db.tender.count()).toBe(total);
  });
});
