import { createIsolatedDatabase, getTestInfra } from '@noticelens/db/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdvisoryLockAcquirer,
  type AcquireAdvisoryLock,
} from '../src/ingest/advisory-lock.js';

describe('advisory lock', () => {
  let dropDatabase: () => Promise<void>;
  let acquire: AcquireAdvisoryLock;

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    acquire = createAdvisoryLockAcquirer(database.urlFor('app_worker'));
  });

  afterAll(async () => {
    await dropDatabase();
  });

  it('lets only one holder take the lock and frees it on release', async () => {
    const first = await acquire('ingest:test');
    const second = await acquire('ingest:test');

    expect(first).not.toBeNull();
    expect(second).toBeNull();

    await first?.release();
    const third = await acquire('ingest:test');

    expect(third).not.toBeNull();
    await third?.release();
  });

  it('keeps different keys independent', async () => {
    const a = await acquire('ingest:a');
    const b = await acquire('ingest:b');

    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    await a?.release();
    await b?.release();
  });
});
