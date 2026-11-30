import { getTestInfra, uniqueRedisPrefix } from '@tenderlens/db/test';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiError } from '../src/errors/api-error';
import { IpRateLimiter } from '../src/auth/ip-rate-limiter';
import { LoginLockoutService } from '../src/auth/login-lockout.service';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('redis backed auth protections', () => {
  let redis: Redis;

  beforeAll(() => {
    redis = new Redis(getTestInfra().redisUrl);
  });

  afterAll(async () => {
    await redis.quit();
  });

  describe('LoginLockoutService', () => {
    const make = (options = {}) =>
      new LoginLockoutService(redis, { prefix: uniqueRedisPrefix(), ...options });

    it('allows attempts below the failure threshold', async () => {
      const lockout = make();

      for (let i = 0; i < 4; i += 1) await lockout.recordFailure('ana@example.com');

      await expect(lockout.assertNotLocked('ana@example.com')).resolves.toBeUndefined();
    });

    it('reports the lock on the failure that triggers it', async () => {
      const lockout = make();
      const results: boolean[] = [];

      for (let i = 0; i < 5; i += 1) results.push(await lockout.recordFailure('ana@example.com'));

      expect(results).toEqual([false, false, false, false, true]);
    });

    it('locks the account on the fifth failure within the window', async () => {
      const lockout = make();

      for (let i = 0; i < 5; i += 1) await lockout.recordFailure('ana@example.com');

      const error = await lockout.assertNotLocked('ana@example.com').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe('RATE_LIMITED');
      expect((error as ApiError).details?.['retryAfterSeconds']).toBeGreaterThan(0);
    });

    it('treats email case and whitespace as the same account', async () => {
      const lockout = make();

      for (let i = 0; i < 5; i += 1)
        await lockout.recordFailure(i % 2 ? ' ANA@example.com ' : 'ana@example.com');

      await expect(lockout.assertNotLocked('Ana@Example.com')).rejects.toBeInstanceOf(ApiError);
    });

    it('does not lock other accounts', async () => {
      const lockout = make();

      for (let i = 0; i < 5; i += 1) await lockout.recordFailure('ana@example.com');

      await expect(lockout.assertNotLocked('bo@example.com')).resolves.toBeUndefined();
    });

    it('locks unknown emails the same way so existence is not revealed', async () => {
      const lockout = make();

      for (let i = 0; i < 5; i += 1) await lockout.recordFailure('nobody@example.com');

      await expect(lockout.assertNotLocked('nobody@example.com')).rejects.toBeInstanceOf(ApiError);
    });

    it('clears failures after a successful login', async () => {
      const lockout = make();
      for (let i = 0; i < 4; i += 1) await lockout.recordFailure('ana@example.com');

      await lockout.reset('ana@example.com');
      await lockout.recordFailure('ana@example.com');

      await expect(lockout.assertNotLocked('ana@example.com')).resolves.toBeUndefined();
    });

    it('unlocks once the lock period ends', async () => {
      const lockout = make({ lockSeconds: 1 });
      for (let i = 0; i < 5; i += 1) await lockout.recordFailure('ana@example.com');
      await expect(lockout.assertNotLocked('ana@example.com')).rejects.toBeInstanceOf(ApiError);

      await sleep(1_200);

      await expect(lockout.assertNotLocked('ana@example.com')).resolves.toBeUndefined();
    });

    it('forgets failures that fall outside the window', async () => {
      const lockout = make({ windowSeconds: 1 });
      for (let i = 0; i < 4; i += 1) await lockout.recordFailure('ana@example.com');

      await sleep(1_200);
      await lockout.recordFailure('ana@example.com');

      await expect(lockout.assertNotLocked('ana@example.com')).resolves.toBeUndefined();
    });

    it('stores no plain email address in redis', async () => {
      const prefix = uniqueRedisPrefix();
      const lockout = new LoginLockoutService(redis, { prefix });

      await lockout.recordFailure('ana@example.com');
      const keys = await redis.keys(`${prefix}*`);

      expect(keys.length).toBeGreaterThan(0);
      expect(keys.join(' ')).not.toContain('ana');
    });
  });

  describe('IpRateLimiter', () => {
    const make = () => new IpRateLimiter(redis, { prefix: uniqueRedisPrefix() });

    it('allows requests up to the limit', async () => {
      const limiter = make();

      for (let i = 0; i < 20; i += 1) {
        expect((await limiter.consume('203.0.113.7', 'auth', 20, 60)).allowed).toBe(true);
      }
    });

    it('blocks the request over the limit and reports a retry delay', async () => {
      const limiter = make();
      for (let i = 0; i < 20; i += 1) await limiter.consume('203.0.113.7', 'auth', 20, 60);

      const result = await limiter.consume('203.0.113.7', 'auth', 20, 60);

      expect(result.allowed).toBe(false);
      expect(result.retryAfterSeconds).toBeGreaterThan(0);
      expect(result.retryAfterSeconds).toBeLessThanOrEqual(60);
    });

    it('tracks addresses and scopes independently', async () => {
      const limiter = make();
      for (let i = 0; i < 3; i += 1) await limiter.consume('203.0.113.7', 'auth', 3, 60);

      expect((await limiter.consume('203.0.113.8', 'auth', 3, 60)).allowed).toBe(true);
      expect((await limiter.consume('203.0.113.7', 'other', 3, 60)).allowed).toBe(true);
      expect((await limiter.consume('203.0.113.7', 'auth', 3, 60)).allowed).toBe(false);
    });

    it('frees capacity once the window slides past old requests', async () => {
      const limiter = make();
      for (let i = 0; i < 2; i += 1) await limiter.consume('203.0.113.7', 'auth', 2, 1);
      expect((await limiter.consume('203.0.113.7', 'auth', 2, 1)).allowed).toBe(false);

      await sleep(1_200);

      expect((await limiter.consume('203.0.113.7', 'auth', 2, 1)).allowed).toBe(true);
    });

    it('does not extend the block when blocked requests keep coming', async () => {
      const limiter = make();
      for (let i = 0; i < 2; i += 1) await limiter.consume('203.0.113.7', 'auth', 2, 1);
      for (let i = 0; i < 20; i += 1) await limiter.consume('203.0.113.7', 'auth', 2, 1);

      await sleep(1_200);

      expect((await limiter.consume('203.0.113.7', 'auth', 2, 1)).allowed).toBe(true);
    });
  });
});
