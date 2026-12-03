import { dimensionSuffix, dimensionsFor } from './quota';
import type { QuotaStore, TakeOutcome, TakeRequest } from './quota';

export interface RedisEvalClient {
  eval(script: string, numKeys: number, ...args: (string | number)[]): Promise<unknown>;
}

const KEY_TTL_MS = 2 * 86_400_000;
const NOT_GRANTABLE = -1;

const TAKE_SCRIPT = `
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local ttl = tonumber(ARGV[1])
local n = tonumber(ARGV[2])
local tokens = {}
local wait = 0
local granted = true
for i = 1, n do
  local o = 3 + (i - 1) * 4
  local capacity = tonumber(ARGV[o])
  local refill = tonumber(ARGV[o + 1])
  local cost = tonumber(ARGV[o + 2])
  local floor = tonumber(ARGV[o + 3])
  local state = redis.call('HMGET', KEYS[i], 'tokens', 'ts')
  local current = tonumber(state[1])
  local ts = tonumber(state[2])
  if current == nil then
    current = capacity
    ts = now
  end
  local elapsed = now - ts
  if elapsed < 0 then elapsed = 0 end
  current = math.min(capacity, current + elapsed * refill)
  tokens[i] = current
  local needed = cost + floor
  if current < needed then
    granted = false
    if needed > capacity then
      wait = -1
    elseif wait ~= -1 then
      local w = math.ceil((needed - current) / refill)
      if w > wait then wait = w end
    end
  end
end
if granted then
  for i = 1, n do
    local o = 3 + (i - 1) * 4
    local cost = tonumber(ARGV[o + 2])
    redis.call('HSET', KEYS[i], 'tokens', tostring(tokens[i] - cost), 'ts', tostring(now))
    redis.call('PEXPIRE', KEYS[i], ttl)
  end
  return {1, 0}
end
return {0, wait}
`;

export function createRedisQuotaStore(redis: RedisEvalClient, keyPrefix: string): QuotaStore {
  return {
    async tryTake(request: TakeRequest): Promise<TakeOutcome> {
      const dimensions = dimensionsFor(request);
      const keys = dimensions.map((d) => `{${keyPrefix}:llm:quota:${request.provider}}:${dimensionSuffix(d)}`);
      const args = dimensions.flatMap((d) => [d.params.capacity, d.params.refillPerMs, d.cost, d.floor]);
      const reply = await redis.eval(TAKE_SCRIPT, keys.length, ...keys, KEY_TTL_MS, keys.length, ...args);
      if (!Array.isArray(reply) || reply.length !== 2) {
        throw new Error('Unexpected quota script reply');
      }
      const [granted, waitMs] = reply as [number, number];
      if (granted === 1) {
        return { granted: true, waitMs: 0 };
      }
      return { granted: false, waitMs: waitMs === NOT_GRANTABLE ? Number.POSITIVE_INFINITY : waitMs };
    },
  };
}
