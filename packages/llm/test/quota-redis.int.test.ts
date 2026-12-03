import { getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createRedisQuotaStore } from '../src/redis-quota';

const limits = { rpm: 10, tpm: 100_000, rpd: 1_000 };

describe('redis quota store', () => {
  let redis: Redis;

  beforeAll(() => {
    redis = new Redis(getTestInfra().redisUrl);
  });

  afterAll(async () => {
    await redis.quit();
  });

  const request = (overrides: Partial<{ reserveFraction: number; tokens: number; provider: string }> = {}) => ({
    provider: overrides.provider ?? 'gemini',
    limits,
    tokens: overrides.tokens ?? 10,
    reserveFraction: overrides.reserveFraction ?? 0,
    now: Date.now(),
  });

  test('grants until the minute bucket is empty then reports a wait', async () => {
    const store = createRedisQuotaStore(redis, uniqueRedisPrefix());
    for (let i = 0; i < 10; i += 1) {
      expect((await store.tryTake(request())).granted).toBe(true);
    }
    const denied = await store.tryTake(request());
    expect(denied.granted).toBe(false);
    expect(denied.waitMs).toBeGreaterThan(0);
    expect(denied.waitMs).toBeLessThanOrEqual(6_000);
  });

  test('is atomic under concurrent callers', async () => {
    const store = createRedisQuotaStore(redis, uniqueRedisPrefix());
    const outcomes = await Promise.all(Array.from({ length: 50 }, () => store.tryTake(request())));
    expect(outcomes.filter((outcome) => outcome.granted)).toHaveLength(10);
  });

  test('background callers leave the interactive reserve untouched', async () => {
    const store = createRedisQuotaStore(redis, uniqueRedisPrefix());
    const background = await Promise.all(
      Array.from({ length: 20 }, () => store.tryTake(request({ reserveFraction: 0.2 }))),
    );
    expect(background.filter((outcome) => outcome.granted)).toHaveLength(8);
    expect((await store.tryTake(request())).granted).toBe(true);
  });

  test('a denied multi-dimension take consumes nothing', async () => {
    const store = createRedisQuotaStore(redis, uniqueRedisPrefix());
    const tooBig = await store.tryTake(request({ tokens: 200_000 }));
    expect(tooBig).toEqual({ granted: false, waitMs: Number.POSITIVE_INFINITY });
    for (let i = 0; i < 10; i += 1) {
      expect((await store.tryTake(request())).granted).toBe(true);
    }
  });

  test('providers do not share buckets', async () => {
    const store = createRedisQuotaStore(redis, uniqueRedisPrefix());
    for (let i = 0; i < 10; i += 1) {
      await store.tryTake(request());
    }
    expect((await store.tryTake(request({ provider: 'groq' }))).granted).toBe(true);
  });
});
