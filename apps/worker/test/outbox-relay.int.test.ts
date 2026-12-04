import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  enqueueOutbox,
  OUTBOX_MAX_ATTEMPTS,
  OutboxRelay,
  type EnqueueJob,
} from '../src/ingest/outbox.js';

const quiet = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => quiet,
} as never;

describe('outbox relay', () => {
  let db: WorkerClient;
  let dropDatabase: () => Promise<void>;
  let redis: Redis;
  let queue: Queue;

  beforeAll(async () => {
    const infra = getTestInfra();
    const database = await createIsolatedDatabase(infra);
    dropDatabase = database.drop;
    db = createWorkerClient(database.urlFor('app_worker'));
    redis = new Redis(infra.redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue('ingest', { connection: redis, prefix: uniqueRedisPrefix() });
  });

  afterAll(async () => {
    await queue.close();
    redis.disconnect();
    await db.close();
    await dropDatabase();
  });

  const enqueue: EnqueueJob = (_queue, jobName, payload) =>
    queue.add(jobName, payload, { jobId: payload.jobKey });
  const seed = (keys: string[]) =>
    db.transaction((tx) =>
      enqueueOutbox(
        tx,
        keys.map((jobKey) => ({
          queue: 'ingest',
          jobName: 'ingest.upsert-notice',
          payload: { jobKey },
        })),
      ),
    );
  const pendingCount = () => db.db.outbox.count({ where: { status: 'pending' } });

  it('ignores duplicate job keys when writing the outbox', async () => {
    const first = await seed(['ingest.dup.1', 'ingest.dup.2']);
    const again = await seed(['ingest.dup.1', 'ingest.dup.3']);

    expect([...first].sort()).toEqual(['ingest.dup.1', 'ingest.dup.2']);
    expect([...again]).toEqual(['ingest.dup.3']);
    await new OutboxRelay({ db, enqueue, logger: quiet }).tick();
  });

  it('re-queues a sent row when the same key is enqueued again but leaves pending rows alone', async () => {
    await seed(['ingest.requeue.sent', 'ingest.requeue.pending']);
    await db.db.outbox.update({
      where: { jobKey: 'ingest.requeue.sent' },
      data: { status: 'sent', sentAt: new Date() },
    });

    const queued = await seed(['ingest.requeue.sent', 'ingest.requeue.pending']);

    const row = await db.db.outbox.findUniqueOrThrow({ where: { jobKey: 'ingest.requeue.sent' } });
    expect([...queued]).toEqual(['ingest.requeue.sent']);
    expect(row).toMatchObject({ status: 'pending', sentAt: null, attempts: 0 });
    await new OutboxRelay({ db, enqueue, logger: quiet }).tick();
  });

  it('delivers pending rows to BullMQ with the job key as job id and marks them sent', async () => {
    await seed(['ingest.deliver.1', 'ingest.deliver.2']);

    await new OutboxRelay({ db, enqueue, logger: quiet }).tick();

    expect(await pendingCount()).toBe(0);
    expect((await queue.getJob('ingest.deliver.1'))?.name).toBe('ingest.upsert-notice');
    expect((await queue.getJob('ingest.deliver.2'))?.data).toEqual({ jobKey: 'ingest.deliver.2' });
  });

  it('delivers each row once when two relays run at the same time', async () => {
    const keys = Array.from({ length: 40 }, (_, index) => `ingest.parallel.${index}`);
    await seed(keys);
    let adds = 0;
    const counting: EnqueueJob = async (q, name, payload) => {
      adds += 1;
      return enqueue(q, name, payload);
    };

    const sent = await Promise.all([
      new OutboxRelay({ db, enqueue: counting, logger: quiet, batchSize: 10 }).tick(),
      new OutboxRelay({ db, enqueue: counting, logger: quiet, batchSize: 10 }).tick(),
    ]);

    expect(sent.reduce((total, value) => total + value, 0)).toBe(20);
    expect(adds).toBe(20);
    await new OutboxRelay({ db, enqueue: counting, logger: quiet, batchSize: 100 }).tick();
    expect(adds).toBe(40);
    expect(await pendingCount()).toBe(0);
  });

  it('recovers when the relay is killed after enqueueing but before committing', async () => {
    const keys = Array.from({ length: 5 }, (_, index) => `ingest.crash.${index}`);
    await seed(keys);
    const dying = {
      transaction: async <T>(fn: Parameters<WorkerClient['transaction']>[0]): Promise<T> => {
        await db.transaction(async (tx) => {
          await fn(tx);
          throw new Error('relay killed before commit');
        });
        return undefined as T;
      },
    };

    await expect(new OutboxRelay({ db: dying, enqueue, logger: quiet }).tick()).rejects.toThrow(
      'relay killed',
    );
    expect(await pendingCount()).toBe(5);

    await new OutboxRelay({ db, enqueue, logger: quiet }).tick();

    expect(await pendingCount()).toBe(0);
    const jobs = await queue.getJobs(
      ['waiting', 'delayed', 'active', 'completed', 'failed'],
      0,
      200,
    );
    const crashJobs = jobs.filter((job) => job.id?.startsWith('ingest.crash.'));
    expect(crashJobs).toHaveLength(5);
    expect(new Set(crashJobs.map((job) => job.id)).size).toBe(5);
  });

  it('backs off rows whose enqueue fails and keeps delivering the others', async () => {
    await seed(['ingest.flaky.bad', 'ingest.flaky.good']);
    const flaky: EnqueueJob = async (q, name, payload) => {
      if (payload.jobKey === 'ingest.flaky.bad') throw new Error('redis down');
      return enqueue(q, name, payload);
    };

    const sent = await new OutboxRelay({ db, enqueue: flaky, logger: quiet }).tick();

    const bad = await db.db.outbox.findUniqueOrThrow({ where: { jobKey: 'ingest.flaky.bad' } });
    expect(sent).toBe(1);
    expect(bad.status).toBe('pending');
    expect(bad.attempts).toBe(1);
    expect(bad.availableAt.getTime()).toBeGreaterThan(Date.now());
  });

  describe('attempt cap', () => {
    const alwaysFail: EnqueueJob = async () => {
      throw new Error('redis down');
    };
    const errors: unknown[][] = [];
    const recordingLogger = {
      info: () => undefined,
      warn: () => undefined,
      error: (...args: unknown[]) => errors.push(args),
      child: () => recordingLogger,
    } as never;

    it('marks a row dead on the failure that reaches the cap and stops retrying it', async () => {
      await seed(['ingest.cap.poison']);
      await db.db.outbox.update({
        where: { jobKey: 'ingest.cap.poison' },
        data: { attempts: OUTBOX_MAX_ATTEMPTS - 1 },
      });

      await new OutboxRelay({ db, enqueue: alwaysFail, logger: recordingLogger }).tick();

      const row = await db.db.outbox.findUniqueOrThrow({ where: { jobKey: 'ingest.cap.poison' } });
      expect(row).toMatchObject({ status: 'dead', attempts: OUTBOX_MAX_ATTEMPTS });
      expect(JSON.stringify(errors)).toContain('ingest.cap.poison');
      expect(await new OutboxRelay({ db, enqueue, logger: quiet }).tick()).toBe(0);
      expect(await queue.getJob('ingest.cap.poison')).toBeUndefined();
    });

    it('keeps backing off rows that are still under the cap', async () => {
      await seed(['ingest.cap.flaky']);
      await db.db.outbox.update({
        where: { jobKey: 'ingest.cap.flaky' },
        data: { attempts: OUTBOX_MAX_ATTEMPTS - 2 },
      });

      await new OutboxRelay({ db, enqueue: alwaysFail, logger: quiet }).tick();

      const row = await db.db.outbox.findUniqueOrThrow({ where: { jobKey: 'ingest.cap.flaky' } });
      expect(row).toMatchObject({ status: 'pending', attempts: OUTBOX_MAX_ATTEMPTS - 1 });
    });

    it('revives a dead row when the same key is enqueued again', async () => {
      await seed(['ingest.cap.revive']);
      await db.db.outbox.update({
        where: { jobKey: 'ingest.cap.revive' },
        data: { status: 'dead', attempts: OUTBOX_MAX_ATTEMPTS },
      });

      const queued = await seed(['ingest.cap.revive']);

      const row = await db.db.outbox.findUniqueOrThrow({ where: { jobKey: 'ingest.cap.revive' } });
      expect([...queued]).toEqual(['ingest.cap.revive']);
      expect(row).toMatchObject({ status: 'pending', attempts: 0 });
      await new OutboxRelay({ db, enqueue, logger: quiet }).tick();
    });
  });

  it('keeps relaying on its own once started and stops cleanly', async () => {
    await seed(['ingest.loop.1']);
    const relay = new OutboxRelay({ db, enqueue, logger: quiet, intervalMs: 20 });

    relay.start();
    const deadline = Date.now() + 5_000;
    while (
      (await db.db.outbox.count({ where: { jobKey: 'ingest.loop.1', status: 'sent' } })) === 0
    ) {
      if (Date.now() > deadline) throw new Error('relay never delivered the row');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await relay.stop();

    expect(await queue.getJob('ingest.loop.1')).toBeDefined();
  });
});
