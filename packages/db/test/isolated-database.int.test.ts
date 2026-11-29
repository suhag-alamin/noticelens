import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { createIsolatedDatabase, getTestInfra, uniqueRedisPrefix } from './index';

describe('isolated databases', () => {
  const created: Array<() => Promise<void>> = [];

  afterAll(async () => {
    await Promise.all(created.map((drop) => drop()));
  });

  it('gives each caller its own database', async () => {
    const first = await createIsolatedDatabase();
    const second = await createIsolatedDatabase();
    created.push(first.drop, second.drop);

    const a = new pg.Client({ connectionString: first.url });
    const b = new pg.Client({ connectionString: second.url });
    await Promise.all([a.connect(), b.connect()]);
    await a.query('create table only_in_a (id int)');
    const inB = await b.query("select to_regclass('public.only_in_a') as t");
    await Promise.all([a.end(), b.end()]);

    expect(first.url).not.toBe(second.url);
    expect(inB.rows[0].t).toBeNull();
  });

  it('exposes a reachable redis url', () => {
    expect(getTestInfra().redisUrl).toMatch(/^redis:\/\//);
  });

  it('generates distinct redis prefixes', () => {
    expect(uniqueRedisPrefix()).not.toBe(uniqueRedisPrefix());
  });
});
