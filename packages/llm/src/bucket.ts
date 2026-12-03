export interface BucketState {
  tokens: number;
  updatedAt: number;
}

export interface BucketParams {
  capacity: number;
  refillPerMs: number;
}

export interface TakeResult {
  granted: boolean;
  state: BucketState;
  waitMs: number;
}

export function refill(state: BucketState, params: BucketParams, now: number): BucketState {
  const elapsed = Math.max(0, now - state.updatedAt);
  return {
    tokens: Math.min(params.capacity, state.tokens + elapsed * params.refillPerMs),
    updatedAt: now,
  };
}

export function takeFromBucket(
  state: BucketState,
  params: BucketParams,
  cost: number,
  floor: number,
  now: number,
): TakeResult {
  const current = refill(state, params, now);
  const needed = cost + floor;
  if (current.tokens >= needed) {
    return { granted: true, state: { tokens: current.tokens - cost, updatedAt: now }, waitMs: 0 };
  }
  if (needed > params.capacity) {
    return { granted: false, state: current, waitMs: Number.POSITIVE_INFINITY };
  }
  const deficit = needed - current.tokens;
  const waitMs = params.refillPerMs > 0 ? Math.ceil(deficit / params.refillPerMs) : Number.POSITIVE_INFINITY;
  return { granted: false, state: current, waitMs };
}

export function initialBucket(params: BucketParams, now: number): BucketState {
  return { tokens: params.capacity, updatedAt: now };
}
