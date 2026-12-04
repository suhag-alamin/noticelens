import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra } from '@noticelens/db/test';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { recordFailure } from '../src/ingest/failures.js';
import { retryFailure } from '../src/ingest/retry-failure.service.js';
import { loadVariedNotices, type RawNotice } from './ted-fixtures.js';

describe('FR-ING-06 retryFailure', () => {
  let db: WorkerClient;
  let dropDatabase: () => Promise<void>;
  const notice = loadVariedNotices()[0] as RawNotice;
  const publicationNumber = String(notice['publication-number']);

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    db = createWorkerClient(database.urlFor('app_worker'));
  });

  afterAll(async () => {
    await db.close();
    await dropDatabase();
  });

  beforeEach(async () => {
    await db.db.ingestFailure.deleteMany();
    await db.db.tender.deleteMany();
  });

  const seedFailure = (overrides: Record<string, unknown> = {}) =>
    db.db.ingestFailure.create({
      data: {
        publicationNumber,
        stage: 'upsert',
        error: 'boom',
        attempts: 5,
        deadLettered: true,
        ...overrides,
      },
    });
  const ted = (result: RawNotice | null | Error) => ({
    fetchNotice: async () => {
      if (result instanceof Error) throw result;
      return result;
    },
  });

  it('refetches, ingests and resolves a failure', async () => {
    const failure = await seedFailure();

    const outcome = await retryFailure({ db, ted: ted(notice) }, failure.id);

    const row = await db.db.ingestFailure.findUniqueOrThrow({ where: { id: failure.id } });
    expect(outcome).toBe('resolved');
    expect(row.resolvedAt).not.toBeNull();
    expect(await db.db.tender.count({ where: { tedPublicationNumber: publicationNumber } })).toBe(
      1,
    );
  });

  it('keeps the failure open and counts another attempt when TED no longer has the notice', async () => {
    const failure = await seedFailure({ attempts: 2, deadLettered: false });

    const outcome = await retryFailure({ db, ted: ted(null) }, failure.id);

    const row = await db.db.ingestFailure.findUniqueOrThrow({ where: { id: failure.id } });
    expect(outcome).toBe('failed');
    expect(row).toMatchObject({ attempts: 3, resolvedAt: null, deadLettered: false });
    expect(row.error).toContain('not found');
  });

  it('keeps a dead lettered failure dead lettered when the retry fails again', async () => {
    const failure = await seedFailure();

    await retryFailure({ db, ted: ted(new Error('TED responded with 500')) }, failure.id);

    const row = await db.db.ingestFailure.findUniqueOrThrow({ where: { id: failure.id } });
    expect(row).toMatchObject({ attempts: 6, deadLettered: true, resolvedAt: null });
    expect(row.error).toContain('500');
  });

  it('records a normalization failure for a notice that is still malformed', async () => {
    const failure = await seedFailure({ stage: 'normalize' });
    const broken = {
      ...notice,
      'title-proc': undefined,
      'notice-title': undefined,
      'title-lot': undefined,
    };

    const outcome = await retryFailure({ db, ted: ted(broken) }, failure.id);

    const row = await db.db.ingestFailure.findUniqueOrThrow({ where: { id: failure.id } });
    expect(outcome).toBe('failed');
    expect(row.error).toContain('titleOriginal');
  });

  it('skips failures that are already resolved, unknown, or from stages that are not retryable here', async () => {
    const resolved = await seedFailure({ resolvedAt: new Date() });
    const later = await seedFailure({ stage: 'embed' });

    expect(await retryFailure({ db, ted: ted(notice) }, resolved.id)).toBe('skipped');
    expect(await retryFailure({ db, ted: ted(notice) }, later.id)).toBe('skipped');
    expect(
      await retryFailure({ db, ted: ted(notice) }, '0198a1d2-7c11-7b57-9a4e-0a5d5b6d7c10'),
    ).toBe('skipped');
    expect(await db.db.tender.count()).toBe(0);
  });

  describe('recordFailure', () => {
    const record = (attempts?: number) =>
      db.transaction((tx) =>
        recordFailure(tx, {
          runId: null,
          publicationNumber: publicationNumber,
          stage: 'normalize',
          error: 'bad title',
          ...(attempts === undefined ? {} : { attempts }),
        }),
      );

    it('keeps a single open row when many callers record the same failure at once', async () => {
      const outcomes = await Promise.all(Array.from({ length: 8 }, () => record()));

      const rows = await db.db.ingestFailure.findMany({
        where: { publicationNumber, resolvedAt: null },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.attempts).toBe(8);
      expect(outcomes.filter((outcome) => outcome.created)).toHaveLength(1);
    });

    it('increments attempts and flips to dead lettered at the limit', async () => {
      for (let attempt = 1; attempt <= 4; attempt += 1) await record();
      expect(
        (await db.db.ingestFailure.findFirstOrThrow({ where: { publicationNumber } })).deadLettered,
      ).toBe(false);

      const fifth = await record();

      const row = await db.db.ingestFailure.findFirstOrThrow({ where: { publicationNumber } });
      expect(fifth).toEqual({ created: false, deadLettered: true });
      expect(row).toMatchObject({ attempts: 5, deadLettered: true });
    });

    it('uses an explicit attempt count and starts a new row once the old one is resolved', async () => {
      await record(3);
      await db.db.ingestFailure.updateMany({
        where: { publicationNumber },
        data: { resolvedAt: new Date() },
      });

      const again = await record();

      const rows = await db.db.ingestFailure.findMany({
        where: { publicationNumber },
        orderBy: { createdAt: 'asc' },
      });
      expect(again.created).toBe(true);
      expect(rows.map((row) => row.attempts)).toEqual([3, 1]);
    });

    it('inserts a plain row for failures without a publication number', async () => {
      await db.transaction((tx) =>
        recordFailure(tx, { runId: null, publicationNumber: null, stage: 'normalize', error: 'x' }),
      );
      await db.transaction((tx) =>
        recordFailure(tx, { runId: null, publicationNumber: null, stage: 'normalize', error: 'x' }),
      );

      expect(await db.db.ingestFailure.count({ where: { publicationNumber: null } })).toBe(2);
    });
  });
});
