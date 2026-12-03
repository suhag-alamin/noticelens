import { describe, expect, test, vi } from 'vitest';
import { ProviderError } from './errors';
import { DEFAULT_RETRY_POLICY, computeBackoff, retryDelay, withRetry } from './retry';

const policy = { ...DEFAULT_RETRY_POLICY, baseMs: 100, capMs: 1_000, maxAttempts: 3 };

describe('computeBackoff', () => {
  test('applies full jitter below the exponential ceiling', () => {
    expect(computeBackoff(0, policy, () => 0.5)).toBe(50);
    expect(computeBackoff(1, policy, () => 0.5)).toBe(100);
    expect(computeBackoff(2, policy, () => 0.999)).toBe(399);
  });

  test('never exceeds the cap', () => {
    expect(computeBackoff(10, policy, () => 0.999)).toBeLessThan(policy.capMs);
  });

  test('returns zero when random returns zero', () => {
    expect(computeBackoff(3, policy, () => 0)).toBe(0);
  });
});

describe('retryDelay', () => {
  test('prefers Retry-After when it exceeds the jittered backoff', () => {
    const error = new ProviderError('rate_limit', 'slow down', { retryAfterMs: 5_000 });
    expect(retryDelay(error, 0, policy, () => 0.5)).toBe(5_000);
  });

  test('uses backoff when Retry-After is absent', () => {
    const error = new ProviderError('server', 'oops');
    expect(retryDelay(error, 1, policy, () => 0.5)).toBe(100);
  });
});

describe('withRetry', () => {
  const deps = () => ({ sleep: vi.fn().mockResolvedValue(undefined), random: () => 0.5 });

  test('returns the first success without sleeping', async () => {
    const d = deps();
    await expect(withRetry(async () => 'ok', policy, d)).resolves.toBe('ok');
    expect(d.sleep).not.toHaveBeenCalled();
  });

  test('retries retryable errors up to maxAttempts', async () => {
    const d = deps();
    const fn = vi.fn().mockRejectedValue(new ProviderError('server', 'boom', { status: 503 }));
    await expect(withRetry(fn, policy, d)).rejects.toBeInstanceOf(ProviderError);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(d.sleep).toHaveBeenCalledTimes(2);
  });

  test('recovers when a later attempt succeeds', async () => {
    const d = deps();
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new ProviderError('timeout', 'slow'))
      .mockResolvedValueOnce('done');
    await expect(withRetry(fn, policy, d)).resolves.toBe('done');
  });

  test.each(['invalid', 'auth'] as const)('does not retry %s errors', async (kind) => {
    const d = deps();
    const fn = vi.fn().mockRejectedValue(new ProviderError(kind, 'nope'));
    await expect(withRetry(fn, policy, d)).rejects.toBeInstanceOf(ProviderError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test('does not retry non provider errors', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('bug'));
    await expect(withRetry(fn, policy, deps())).rejects.toThrow('bug');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test('gives up immediately when Retry-After is longer than the allowed maximum', async () => {
    const d = deps();
    const fn = vi
      .fn()
      .mockRejectedValue(new ProviderError('rate_limit', 'daily', { retryAfterMs: policy.maxRetryAfterMs + 1 }));
    await expect(withRetry(fn, policy, d)).rejects.toBeInstanceOf(ProviderError);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(d.sleep).not.toHaveBeenCalled();
  });
});
