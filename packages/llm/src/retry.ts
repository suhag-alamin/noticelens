import { ProviderError, isRetryableKind } from './errors';

export interface RetryPolicy {
  maxAttempts: number;
  baseMs: number;
  capMs: number;
  maxRetryAfterMs: number;
}

export interface RetryDeps {
  sleep: (ms: number) => Promise<void>;
  random: () => number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 3,
  baseMs: 500,
  capMs: 8_000,
  maxRetryAfterMs: 15_000,
};

export const defaultRetryDeps: RetryDeps = {
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref()),
  random: Math.random,
};

export function computeBackoff(retryIndex: number, policy: RetryPolicy, random: () => number): number {
  const ceiling = Math.min(policy.capMs, policy.baseMs * 2 ** retryIndex);
  return Math.floor(random() * ceiling);
}

export function retryDelay(error: ProviderError, retryIndex: number, policy: RetryPolicy, random: () => number): number {
  const backoff = computeBackoff(retryIndex, policy, random);
  return Math.max(backoff, error.retryAfterMs ?? 0);
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  policy: RetryPolicy,
  deps: RetryDeps = defaultRetryDeps,
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn(attempt);
    } catch (error) {
      const isLastAttempt = attempt + 1 >= policy.maxAttempts;
      if (!(error instanceof ProviderError) || !isRetryableKind(error.kind) || isLastAttempt) {
        throw error;
      }
      if ((error.retryAfterMs ?? 0) > policy.maxRetryAfterMs) {
        throw error;
      }
      await deps.sleep(retryDelay(error, attempt, policy, deps.random));
      attempt += 1;
    }
  }
}
