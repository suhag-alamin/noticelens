import { getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiError } from '../src/errors/api-error';
import { IpRateLimiter, rateLimitKeyForIp } from '../src/auth/ip-rate-limiter';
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

    it('allows five attempts and blocks the sixth', async () => {
      const lockout = make();

      for (let i = 0; i < 5; i += 1) await lockout.beginAttempt('ana@example.com');

      const error = await lockout.beginAttempt('ana@example.com').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe('RATE_LIMITED');
      expect((error as ApiError).details?.['retryAfterSeconds']).toBeGreaterThan(0);
    });

    it('numbers the attempts so callers can detect the one that exhausts the budget', async () => {
      const lockout = make();
      const numbers: number[] = [];

      for (let i = 0; i < 5; i += 1) numbers.push(await lockout.beginAttempt('ana@example.com'));

      expect(numbers).toEqual([1, 2, 3, 4, 5]);
    });

    it('is atomic under concurrent attempts', async () => {
      const lockout = make();

      const results = await Promise.allSettled(
        Array.from({ length: 20 }, () => lockout.beginAttempt('ana@example.com')),
      );

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(15);
    });

    it('treats email case and whitespace as the same account', async () => {
      const lockout = make();

      for (let i = 0; i < 5; i += 1) {
        await lockout.beginAttempt(i % 2 ? ' ANA@example.com ' : 'ana@example.com');
      }

      await expect(lockout.beginAttempt('Ana@Example.com')).rejects.toBeInstanceOf(ApiError);
    });

    it('does not block other accounts', async () => {
      const lockout = make();
      for (let i = 0; i < 6; i += 1)
        await lockout.beginAttempt('ana@example.com').catch(() => undefined);

      await expect(lockout.beginAttempt('bo@example.com')).resolves.toBe(1);
    });

    it('clears the counter after a successful login', async () => {
      const lockout = make();
      for (let i = 0; i < 4; i += 1) await lockout.beginAttempt('ana@example.com');

      await lockout.reset('ana@example.com');

      expect(await lockout.beginAttempt('ana@example.com')).toBe(1);
    });

    it('keeps the block for the lock period measured from the first blocked attempt', async () => {
      const lockout = make({ lockSeconds: 1 });
      for (let i = 0; i < 5; i += 1) await lockout.beginAttempt('ana@example.com');
      await expect(lockout.beginAttempt('ana@example.com')).rejects.toBeInstanceOf(ApiError);

      await sleep(1_200);

      await expect(lockout.beginAttempt('ana@example.com')).resolves.toBe(1);
    });

    it('does not extend the block when blocked attempts keep arriving', async () => {
      const lockout = make({ lockSeconds: 1 });
      for (let i = 0; i < 5; i += 1) await lockout.beginAttempt('ana@example.com');
      for (let i = 0; i < 10; i += 1)
        await lockout.beginAttempt('ana@example.com').catch(() => undefined);

      await sleep(1_200);

      await expect(lockout.beginAttempt('ana@example.com')).resolves.toBe(1);
    });

    it('forgets attempts that fall outside the window', async () => {
      const lockout = make({ windowSeconds: 1 });
      for (let i = 0; i < 4; i += 1) await lockout.beginAttempt('ana@example.com');

      await sleep(1_200);

      expect(await lockout.beginAttempt('ana@example.com')).toBe(1);
    });

    it('honours a custom failure limit', async () => {
      const lockout = make({ maxFailures: 10 });

      for (let i = 0; i < 10; i += 1) await lockout.beginAttempt('user-id-1');

      await expect(lockout.beginAttempt('user-id-1')).rejects.toBeInstanceOf(ApiError);
    });

    it('stores no plain identifier in redis', async () => {
      const prefix = uniqueRedisPrefix();
      const lockout = new LoginLockoutService(redis, { prefix });

      await lockout.beginAttempt('ana@example.com');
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

  describe('rateLimitKeyForIp', () => {
    it('keeps ipv4 addresses as they are', () => {
      expect(rateLimitKeyForIp('203.0.113.7')).toBe('203.0.113.7');
    });

    it('maps ipv4 mapped ipv6 addresses to the ipv4 address', () => {
      expect(rateLimitKeyForIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
    });

    it('groups ipv6 addresses by their /64 prefix', () => {
      const a = rateLimitKeyForIp('2001:db8:abcd:12:1111:2222:3333:4444');
      const b = rateLimitKeyForIp('2001:db8:abcd:12:ffff:eeee:dddd:cccc');
      const other = rateLimitKeyForIp('2001:db8:abcd:13::1');

      expect(a).toBe(b);
      expect(a).not.toBe(other);
    });

    it('expands compressed ipv6 notation before taking the prefix', () => {
      expect(rateLimitKeyForIp('2001:db8::1')).toBe(
        rateLimitKeyForIp('2001:0db8:0000:0000:0:0:0:2'),
      );
    });

    it('returns unrecognised input unchanged', () => {
      expect(rateLimitKeyForIp('unknown')).toBe('unknown');
    });
  });
});
