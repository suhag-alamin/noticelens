import { createWorkerClient } from '@noticelens/db';
import type { WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase } from '@noticelens/db/test';
import { randomUUID } from 'node:crypto';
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
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const database = await createIsolatedDatabase();
    drop = database.drop;
    client = createWorkerClient(database.urlFor('app_worker'));
  }, 120_000);

  afterAll(async () => {
    await client.close();
    await drop();
  });

  describe('cache store', () => {
    test('round trips a value and overwrites on set', async () => {
      const cache = createPrismaCacheStore(client);
      await cache.set('k1', 'tender.summarize', { title: 'a' }, null);
      expect(await cache.get('k1')).toEqual({ title: 'a' });
      await cache.set('k1', 'tender.summarize', { title: 'b' }, null);
      expect(await cache.get('k1')).toEqual({ title: 'b' });
    });

    test('returns null for unknown keys', async () => {
      expect(await createPrismaCacheStore(client).get('missing')).toBeNull();
    });

    test('treats expired rows as misses', async () => {
      const cache = createPrismaCacheStore(client);
      await cache.set('k2', 'tender.summarize', { title: 'a' }, 60);
      expect(await cache.get('k2')).toEqual({ title: 'a' });
      await client.db.llmCache.update({ where: { key: 'k2' }, data: { expiresAt: new Date(Date.now() - 1_000) } });
      expect(await cache.get('k2')).toBeNull();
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
