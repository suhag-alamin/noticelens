import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';

const MS_PER_SECOND = 1_000;

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
if redis.call('ZCARD', key) >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  return {0, tonumber(oldest[2]) + window - now}
end
redis.call('ZADD', key, now, ARGV[4])
redis.call('PEXPIRE', key, window)
return {1, 0}
`;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface IpRateLimiterOptions {
  prefix: string;
}

export class IpRateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly options: IpRateLimiterOptions,
  ) {}

  async consume(
    address: string,
    scope: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    const key = `${this.options.prefix}:rl:${scope}:${address}`;
    const now = Date.now();
    const reply = await this.redis.eval(
      SLIDING_WINDOW_SCRIPT,
      1,
      key,
      now,
      windowSeconds * MS_PER_SECOND,
      limit,
      `${now}-${randomUUID()}`,
    );
    if (!Array.isArray(reply) || reply.length !== 2)
      throw new Error('unexpected rate limiter reply');
    const [allowed, retryAfterMs] = reply.map(Number) as [number, number];
    return {
      allowed: allowed === 1,
      retryAfterSeconds: allowed === 1 ? 0 : Math.max(1, Math.ceil(retryAfterMs / MS_PER_SECOND)),
    };
  }
}
