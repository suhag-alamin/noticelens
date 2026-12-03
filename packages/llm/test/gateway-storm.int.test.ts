import { getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import type { CacheStore } from '../src/cache';
import type { CallLogEntry } from '../src/call-log';
import { createMemoryCassetteStore } from '../src/cassettes';
import { parseLlmConfig } from '../src/config';
import { LlmUnavailable, QuotaDeferred } from '../src/errors';
import { createLlmGateway } from '../src/gateway';
import { FakeProvider } from '../src/providers/fake';
import { QuotaScheduler } from '../src/quota';
import { createRedisQuotaStore } from '../src/redis-quota';

const schema = z.object({ answer: z.string() });
const reply = JSON.stringify({ answer: 'ok' });
const limits = { rpm: 100, tpm: 1_000_000, rpd: 10_000 };
const STORM_MS = 120_000;

function memoryCache(): CacheStore {
  const entries = new Map<string, unknown>();
  return {
    async get(key) {
      return entries.get(key) ?? null;
    },
    async set(key, _task, value) {
      entries.set(key, value);
    },
  };
}

describe('llm gateway during a 429 storm', () => {
  let redis: Redis;

  beforeAll(() => {
    redis = new Redis(getTestInfra().redisUrl);
  });

  afterAll(async () => {
    await redis.quit();
  });

  function build() {
    const primary = new FakeProvider({ name: 'gemini', model: 'gem', fixtures: { 'match.judge': reply } });
    const fallback = new FakeProvider({ name: 'groq', model: 'grq', fixtures: { 'match.judge': reply } });
    const rows: CallLogEntry[] = [];
    const config = parseLlmConfig({
      mode: 'live',
      enabled: true,
      cassetteDir: 'unused',
      providers: [{ name: 'gemini', apiKey: 'k', model: 'gem', limits }],
      backgroundMaxWaitMs: 0,
    });
    const gateway = createLlmGateway({
      config,
      providers: [
        { provider: primary, limits },
        { provider: fallback, limits },
      ],
      cache: memoryCache(),
      callLog: {
        async record(entry) {
          rows.push(entry);
        },
      },
      quota: new QuotaScheduler(createRedisQuotaStore(redis, uniqueRedisPrefix()), {
        interactiveReserve: 0.2,
        backgroundMaxWaitMs: 0,
        workspaceShare: 1,
        systemShare: 1,
      }),
      prompts: {
        async load(task, version) {
          return { task, version, schema: 'S', changelog: undefined, body: 'Judge the match.' };
        },
      },
      cassettes: createMemoryCassetteStore(),
      report: vi.fn(),
      retryDeps: { sleep: async () => undefined, random: () => 0 },
    });
    return { gateway, primary, fallback, rows };
  }

  const request = (priority: 'interactive' | 'background', n: number) => ({
    task: 'match.judge',
    promptVersion: 'v1',
    input: { variables: { n: String(n) } },
    schema,
    maxOutputTokens: 100,
    priority,
    workspaceId: null,
    cacheScope: 'global' as const,
  });

  test('background requests are deferred with the Retry-After instead of failing', async () => {
    const { gateway, primary, fallback } = build();
    for (const provider of [primary, fallback]) {
      provider.configure({ rateLimitedUntil: Date.now() + STORM_MS, retryAfterMs: 3_000 });
    }
    const error = await gateway.generate(request('background', 1)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(QuotaDeferred);
    expect((error as QuotaDeferred).retryAfterMs).toBe(3_000);
  });

  test('interactive requests fail over to the fallback provider while the primary is limited', async () => {
    const { gateway, primary, fallback, rows } = build();
    primary.configure({ rateLimitedUntil: Date.now() + STORM_MS, retryAfterMs: 1 });
    const results = await Promise.all([1, 2, 3].map((n) => gateway.generate(request('interactive', n))));
    expect(results.every((result) => result.provider === 'groq')).toBe(true);
    expect(fallback.calls).toBe(3);
    expect(rows.filter((row) => row.status === 'fallback')).toHaveLength(3);
  });

  test('interactive requests fail with LlmUnavailable when every provider is limited', async () => {
    const { gateway, primary, fallback } = build();
    for (const provider of [primary, fallback]) {
      provider.configure({ rateLimitedUntil: Date.now() + STORM_MS });
    }
    await expect(gateway.generate(request('interactive', 9))).rejects.toBeInstanceOf(LlmUnavailable);
  });

  test('requests recover once the storm ends', async () => {
    const { gateway, primary } = build();
    primary.configure({ rateLimitedUntil: Date.now() + STORM_MS });
    await gateway.generate(request('interactive', 20));
    primary.configure({});
    const result = await gateway.generate(request('interactive', 21));
    expect(result.provider).toBeDefined();
  });
});
