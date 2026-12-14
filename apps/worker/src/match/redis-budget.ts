import {
  JUDGE_BUDGET_TTL_SECONDS,
  judgeBudgetKey,
} from '@noticelens/shared';
import type { Redis } from 'ioredis';
import type { JudgeBudget } from './deps';

const CLAIM_SCRIPT = `
local used = redis.call('INCR', KEYS[1])
if used == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
if used > tonumber(ARGV[1]) then
  redis.call('DECR', KEYS[1])
  return 0
end
return 1`;

const RELEASE_SCRIPT = `
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
if used > 0 then redis.call('DECR', KEYS[1]) end
return used`;

export class RedisJudgeBudget implements JudgeBudget {
  constructor(
    private readonly redis: Pick<Redis, 'eval' | 'get'>,
    private readonly prefix: string,
  ) {}

  private key(profileId: string, day: string): string {
    return `${this.prefix}:${judgeBudgetKey(profileId, day)}`;
  }

  async used(profileId: string, day: string): Promise<number> {
    const value = await this.redis.get(this.key(profileId, day));
    return value === null ? 0 : Number(value);
  }

  async claim(profileId: string, day: string, limit: number): Promise<boolean> {
    const result = await this.redis.eval(
      CLAIM_SCRIPT,
      1,
      this.key(profileId, day),
      String(limit),
      String(JUDGE_BUDGET_TTL_SECONDS),
    );
    return Number(result) === 1;
  }

  async release(profileId: string, day: string): Promise<void> {
    await this.redis.eval(RELEASE_SCRIPT, 1, this.key(profileId, day));
  }
}
