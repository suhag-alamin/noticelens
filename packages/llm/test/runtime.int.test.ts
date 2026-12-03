import { createWorkerClient } from '@noticelens/db';
import type { WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { Redis } from 'ioredis';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { parseLlmConfig } from '../src/config';
import { FakeProvider } from '../src/providers/fake';
import { createLlmRuntime } from '../src/runtime';

const schema = z.object({ title: z.string() });
const limits = { rpm: 100, tpm: 1_000_000, rpd: 10_000 };

describe('llm runtime', () => {
  let client: WorkerClient;
  let redis: Redis;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const database = await createIsolatedDatabase();
    drop = database.drop;
    client = createWorkerClient(database.urlFor('app_worker'));
    redis = new Redis(getTestInfra().redisUrl);
  }, 120_000);

  afterAll(async () => {
    await client.close();
    await redis.quit();
    await drop();
  });

  test('wires redis quotas, prisma cache and call log around the gateway', async () => {
    const config = parseLlmConfig({
      mode: 'fake',
      enabled: true,
      cassetteDir: 'unused',
      promptsDir: new URL('./prompts', import.meta.url).pathname,
      providers: [{ name: 'gemini', apiKey: 'k', model: 'gem', limits }],
    });
    const provider = new FakeProvider({ name: 'gemini', model: 'gem', fixtures: { 'test.task': '{"title":"ok"}' } });
    const runtime = createLlmRuntime({
      config,
      redis,
      keyPrefix: uniqueRedisPrefix(),
      workerClient: client,
      actorId: 'system:llm',
      report: () => undefined,
      providers: [{ provider, limits }],
    });
    const request = {
      task: 'test.task',
      promptVersion: 'v1',
      input: { variables: { n: '1' } },
      schema,
      maxOutputTokens: 100,
      priority: 'background' as const,
      workspaceId: null,
      cacheScope: 'global' as const,
    };
    const first = await runtime.gateway.generate(request);
    const second = await runtime.gateway.generate(request);
    expect(first).toMatchObject({ data: { title: 'ok' }, cached: false, provider: 'gemini' });
    expect(second.cached).toBe(true);
    expect(provider.calls).toBe(1);
    const rows = await client.db.llmCall.findMany({ where: { task: 'test.task' } });
    expect(rows.map((row) => [row.status, row.cached]).sort()).toEqual([['ok', false], ['ok', true]]);
    expect(await client.db.llmCache.count()).toBeGreaterThanOrEqual(1);
  });

  test('refuses fake mode without injected providers', () => {
    const config = parseLlmConfig({
      mode: 'fake',
      enabled: true,
      cassetteDir: 'unused',
      providers: [{ name: 'gemini', apiKey: 'k', model: 'gem', limits }],
    });
    expect(() =>
      createLlmRuntime({ config, redis, keyPrefix: 'p', workerClient: client, actorId: 'a', report: () => undefined }),
    ).toThrow(/injected providers/);
  });
});
