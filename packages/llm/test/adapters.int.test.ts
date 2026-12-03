import { createWorkerClient } from '@noticelens/db';
import type { WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase } from '@noticelens/db/test';
import type { IsolatedDatabase } from '@noticelens/db/test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createPrismaCacheStore, createPrismaCallLog } from '../src/adapters/prisma';
import type { CallLogEntry } from '../src/call-log';

const entry = (workspaceId: string | null): CallLogEntry => ({
  workspaceId,
  task: 'tender.summarize',
  promptVersion: 'v1',
  provider: 'gemini',
  model: 'gem',
  tokensIn: 12,
  tokensOut: 6,
  latencyMs: 250,
  cached: false,
  status: 'ok',
  errorCode: null,
});

describe('prisma adapters', () => {
  let client: WorkerClient;
  let database: IsolatedDatabase;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    database = await createIsolatedDatabase();
    drop = database.drop;
    client = createWorkerClient(database.urlFor('app_worker'));
  }, 120_000);

  afterAll(async () => {
    await client.close();
    await drop();
  });

  describe('cache store', () => {
    const insertWorkspace = async (): Promise<string> => {
      const id = randomUUID();
      const admin = new pg.Client({ connectionString: database.url });
      await admin.connect();
      try {
        await admin.query('insert into workspaces (id, name, slug) values ($1, $2, $3)', [id, 'W', `w-${id}`]);
      } finally {
        await admin.end();
      }
      return id;
    };

    const deleteWorkspace = async (id: string): Promise<void> => {
      const admin = new pg.Client({ connectionString: database.url });
      await admin.connect();
      try {
        await admin.query('delete from workspaces where id = $1', [id]);
      } finally {
        await admin.end();
      }
    };

    test('round trips a shared value and overwrites on set', async () => {
      const cache = createPrismaCacheStore(client, 'system:llm');
      await cache.set('k1', 'tender.summarize', { title: 'a' }, null, null);
      expect(await cache.get('k1', null)).toEqual({ title: 'a' });
      await cache.set('k1', 'tender.summarize', { title: 'b' }, null, null);
      expect(await cache.get('k1', null)).toEqual({ title: 'b' });
    });

    test('returns null for unknown keys', async () => {
      expect(await createPrismaCacheStore(client, 'system:llm').get('missing', null)).toBeNull();
    });

    test('treats expired rows as misses', async () => {
      const cache = createPrismaCacheStore(client, 'system:llm');
      await cache.set('k2', 'tender.summarize', { title: 'a' }, 60, null);
      expect(await cache.get('k2', null)).toEqual({ title: 'a' });
      await client.db.llmCache.update({ where: { key: 'k2' }, data: { expiresAt: new Date(Date.now() - 1_000) } });
      expect(await cache.get('k2', null)).toBeNull();
    });

    test('a workspace entry is only served to its own workspace', async () => {
      const cache = createPrismaCacheStore(client, 'system:llm');
      const a = await insertWorkspace();
      const b = await insertWorkspace();
      await cache.set('scoped', 'match.judge', { ok: true }, 60, a);
      expect(await cache.get('scoped', a)).toEqual({ ok: true });
      expect(await cache.get('scoped', b)).toBeNull();
      expect(await cache.get('scoped', null)).toBeNull();
    });

    test('a shared entry is not served as a workspace entry', async () => {
      const cache = createPrismaCacheStore(client, 'system:llm');
      const a = await insertWorkspace();
      await cache.set('shared', 'tender.summarize', { ok: true }, null, null);
      expect(await cache.get('shared', a)).toBeNull();
    });

    test('deleting a workspace removes its cache entries and keeps shared ones', async () => {
      const cache = createPrismaCacheStore(client, 'system:llm');
      const a = await insertWorkspace();
      await cache.set('erase-me', 'match.judge', { ok: true }, 60, a);
      await cache.set('keep-me', 'tender.summarize', { ok: true }, null, null);
      await deleteWorkspace(a);
      expect(await client.db.llmCache.findUnique({ where: { key: 'erase-me' } })).toBeNull();
      expect(await client.db.llmCache.findUnique({ where: { key: 'keep-me' } })).not.toBeNull();
    });

    test('purgeExpired removes only expired rows', async () => {
      const cache = createPrismaCacheStore(client, 'system:llm');
      await cache.set('old', 'tender.summarize', { n: 1 }, 60, null);
      await cache.set('fresh', 'tender.summarize', { n: 2 }, 3_600, null);
      await client.db.llmCache.update({ where: { key: 'old' }, data: { expiresAt: new Date(Date.now() - 1_000) } });
      expect(await cache.purgeExpired()).toBeGreaterThanOrEqual(1);
      expect(await client.db.llmCache.findUnique({ where: { key: 'old' } })).toBeNull();
      expect(await client.db.llmCache.findUnique({ where: { key: 'fresh' } })).not.toBeNull();
    });
  });

  describe('call log', () => {
    test('writes a tenant row through the workspace context', async () => {
      const workspaceId = randomUUID();
      await createPrismaCallLog(client, 'system:llm').record(entry(workspaceId));
      const rows = await client.withWorkspace({ workspaceId, userId: 'system:llm' }, (tx) =>
        tx.llmCall.findMany({ where: { workspaceId } }),
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ task: 'tender.summarize', provider: 'gemini', tokensIn: 12, status: 'ok' });
    });

    test('writes a global row with no workspace', async () => {
      await createPrismaCallLog(client, 'system:llm').record({ ...entry(null), task: 'global.task' });
      const rows = await client.db.llmCall.findMany({ where: { task: 'global.task' } });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.workspaceId).toBeNull();
    });

    test('keeps tenant rows invisible to other workspaces', async () => {
      const a = randomUUID();
      const b = randomUUID();
      await createPrismaCallLog(client, 'system:llm').record({ ...entry(a), task: 'isolation.task' });
      const seenByB = await client.withWorkspace({ workspaceId: b, userId: 'system:llm' }, (tx) =>
        tx.llmCall.findMany({ where: { task: 'isolation.task' } }),
      );
      expect(seenByB).toHaveLength(0);
    });
  });
});
