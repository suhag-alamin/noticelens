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

const IPV6_PREFIX_GROUPS = 4;
const IPV4_MAPPED = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

function expandIpv6(address: string): string[] | null {
  const [head = '', tail, ...extra] = address.split('::');
  if (extra.length > 0) return null;
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? left.length !== 8 : missing < 0) return null;
  const groups =
    tail === undefined ? left : [...left, ...Array<string>(missing).fill('0'), ...right];
  return groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group)) ? groups : null;
}

export function rateLimitKeyForIp(address: string): string {
  const mapped = IPV4_MAPPED.exec(address);
  if (mapped?.[1]) return mapped[1];
  if (!address.includes(':')) return address;
  const groups = expandIpv6(address);
  if (!groups) return address;
  return groups
    .slice(0, IPV6_PREFIX_GROUPS)
    .map((group) => group.toLowerCase().padStart(4, '0'))
    .join(':')
    .concat('::/64');
}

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
    const key = `${this.options.prefix}:rl:${scope}:${rateLimitKeyForIp(address)}`;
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
