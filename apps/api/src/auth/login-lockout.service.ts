import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';
import { ApiError } from '../errors/api-error';

const DEFAULT_MAX_FAILURES = 5;
const DEFAULT_WINDOW_SECONDS = 15 * 60;
const DEFAULT_LOCK_SECONDS = 15 * 60;

export interface LoginLockoutOptions {
  prefix: string;
  maxFailures?: number;
  windowSeconds?: number;
  lockSeconds?: number;
}

export class LoginLockoutService {
  private readonly maxFailures: number;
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

  async assertNotLocked(email: string): Promise<void> {
    const ttl = await this.redis.ttl(this.lockKey(email));
    if (ttl > 0) {
      throw new ApiError('RATE_LIMITED', 'Too many failed attempts. Try again later.', {
        retryAfterSeconds: ttl,
      });
    }
  }

  async recordFailure(email: string): Promise<boolean> {
    const failKey = this.failKey(email);
    const results = await this.redis
      .multi()
      .incr(failKey)
      .expire(failKey, this.windowSeconds, 'NX')
      .exec();
    const [error, count] = results?.[0] ?? [
      new Error('redis transaction returned no result'),
      undefined,
    ];
    if (error) throw error;
    if (typeof count !== 'number' || !Number.isFinite(count)) {
      throw new Error('unexpected failure counter value');
    }
    if (count < this.maxFailures) return false;
    await this.redis
      .multi()
      .set(this.lockKey(email), '1', 'EX', this.lockSeconds)
      .del(failKey)
      .exec();
    return true;
  }

  async reset(email: string): Promise<void> {
    await this.redis.del(this.failKey(email));
  }

  private digest(email: string): string {
    return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  }

  private failKey(email: string): string {
    return `${this.options.prefix}:fail:${this.digest(email)}`;
  }

  private lockKey(email: string): string {
    return `${this.options.prefix}:lock:${this.digest(email)}`;
  }
}
