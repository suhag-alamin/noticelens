import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedDatabase, getTestInfra } from './index';

const MIGRATION = fileURLToPath(
  new URL('../prisma/migrations/20261204000007_ingest_failures_open_index/migration.sql', import.meta.url),
);

describe('ingest_failures open index', () => {
  let client: pg.Client;
  let dropDatabase: () => Promise<void>;

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase();
  });

  const insert = (number: string | null, stage: string, resolved = false) =>
    client.query(
      `insert into ingest_failures (publication_number, stage, error, resolved_at)
       values ($1, $2, 'boom', ${resolved ? 'now()' : 'null'})`,
      [number, stage],
    );

  it('rejects a second open failure for the same notice and stage', async () => {
    await insert('900001-2026', 'normalize');

    await expect(insert('900001-2026', 'normalize')).rejects.toThrow(/ingest_failures_open_unique/);
  });

  it('allows the same notice in another stage, after a resolve, and without a number', async () => {
    await insert('900002-2026', 'normalize');
    await insert('900002-2026', 'upsert');
    await insert('900003-2026', 'normalize', true);
    await insert('900003-2026', 'normalize');
    await insert(null, 'normalize');
    await insert(null, 'normalize');

    const rows = await client.query("select count(*)::int as n from ingest_failures where publication_number = '900003-2026'");
    expect(rows.rows[0].n).toBe(2);
  });

  it('has the partial indexes the admin queries rely on', async () => {
    const rows = await client.query<{ indexname: string; indexdef: string }>(
      "select indexname, indexdef from pg_indexes where tablename = 'ingest_failures'",
    );

    const byName = new Map(rows.rows.map((row) => [row.indexname, row.indexdef]));
    expect(byName.get('ingest_failures_open_unique')).toMatch(/UNIQUE.*resolved_at IS NULL/);
    expect(byName.get('ingest_failures_open_idx')).toMatch(/id DESC.*resolved_at IS NULL/);
  });

  it('migration resolves older duplicates and keeps the newest open failure', async () => {
    await client.query('drop index ingest_failures_open_unique');
    await client.query('drop index ingest_failures_open_idx');
    await client.query(
      `insert into ingest_failures (publication_number, stage, error, created_at) values
       ('900010-2026', 'upsert', 'old', now() - interval '2 hours'),
       ('900010-2026', 'upsert', 'mid', now() - interval '1 hour'),
       ('900010-2026', 'upsert', 'new', now()),
       ('900011-2026', 'upsert', 'only', now())`,
    );

    await client.query(await readFile(MIGRATION, 'utf8'));

    const open = await client.query<{ error: string }>(
      "select error from ingest_failures where publication_number in ('900010-2026', '900011-2026') and resolved_at is null order by error",
    );
    expect(open.rows.map((row) => row.error)).toEqual(['new', 'only']);
  });
});
