import { describe, expect, test } from 'vitest';
import { initialBucket, refill, takeFromBucket } from './bucket';

const perMinute = { capacity: 60, refillPerMs: 60 / 60_000 };

describe('token bucket math', () => {
  test('starts full', () => {
    expect(initialBucket(perMinute, 1_000)).toEqual({ tokens: 60, updatedAt: 1_000 });
  });

  test('grants and deducts the cost', () => {
    const result = takeFromBucket(initialBucket(perMinute, 0), perMinute, 10, 0, 0);
    expect(result.granted).toBe(true);
    expect(result.state.tokens).toBe(50);
  });

  test('denies when empty and reports the wait until enough tokens exist', () => {
    const empty = { tokens: 0, updatedAt: 0 };
    const result = takeFromBucket(empty, perMinute, 1, 0, 0);
    expect(result.granted).toBe(false);
    expect(result.waitMs).toBe(1_000);
  });

  test('refills proportionally to elapsed time', () => {
    const state = refill({ tokens: 0, updatedAt: 0 }, perMinute, 30_000);
    expect(state.tokens).toBeCloseTo(30);
  });

  test('refill never exceeds capacity', () => {
    expect(refill({ tokens: 50, updatedAt: 0 }, perMinute, 10 * 60_000).tokens).toBe(60);
  });

  test('ignores clock moving backwards', () => {
    expect(refill({ tokens: 5, updatedAt: 1_000 }, perMinute, 500).tokens).toBe(5);
  });

  test('a floor reserves tokens for interactive callers', () => {
    const state = { tokens: 12, updatedAt: 0 };
    const background = takeFromBucket(state, perMinute, 5, 10, 0);
    expect(background.granted).toBe(false);
    expect(background.waitMs).toBe(3_000);
    expect(takeFromBucket(state, perMinute, 5, 0, 0).granted).toBe(true);
  });

  test('cost larger than capacity can never be granted', () => {
    const result = takeFromBucket(initialBucket(perMinute, 0), perMinute, 61, 0, 0);
    expect(result.granted).toBe(false);
  });
});
