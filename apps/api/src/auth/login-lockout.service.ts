import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';
import { ApiError } from '../errors/api-error';

const DEFAULT_MAX_FAILURES = 5;
const DEFAULT_WINDOW_SECONDS = 15 * 60;
const DEFAULT_LOCK_SECONDS = 15 * 60;

const ATTEMPT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if count == tonumber(ARGV[3]) + 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
return {count, redis.call('TTL', KEYS[1])}
`;

export interface LoginLockoutOptions {
  prefix: string;
  maxFailures?: number;
  windowSeconds?: number;
  lockSeconds?: number;
}

export class LoginLockoutService {
  readonly maxFailures: number;
  private readonly windowSeconds: number;
  private readonly lockSeconds: number;

  constructor(
    private readonly redis: Redis,
    private readonly options: LoginLockoutOptions,
  ) {
    this.maxFailures = options.maxFailures ?? DEFAULT_MAX_FAILURES;
    this.windowSeconds = options.windowSeconds ?? DEFAULT_WINDOW_SECONDS;
    this.lockSeconds = options.lockSeconds ?? DEFAULT_LOCK_SECONDS;
  }

  async beginAttempt(identifier: string): Promise<number> {
    const reply = await this.redis.eval(
      ATTEMPT_SCRIPT,
      1,
      this.key(identifier),
      this.windowSeconds,
      this.lockSeconds,
      this.maxFailures,
    );
    if (!Array.isArray(reply) || reply.length !== 2) throw new Error('unexpected lockout reply');
    const [count, ttl] = reply.map(Number) as [number, number];
    if (!Number.isFinite(count)) throw new Error('unexpected attempt counter value');
    if (count > this.maxFailures) {
      throw new ApiError('RATE_LIMITED', 'Too many failed attempts. Try again later.', {
        retryAfterSeconds: Math.max(1, ttl),
      });
    }
    return count;
  }

  async reset(identifier: string): Promise<void> {
    await this.redis.del(this.key(identifier));
  }

  private key(identifier: string): string {
    const digest = createHash('sha256').update(identifier.trim().toLowerCase()).digest('hex');
    return `${this.options.prefix}:attempts:${digest}`;
  }
}
