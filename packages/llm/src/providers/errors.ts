import { ProviderError } from '../errors';
import type { ProviderName } from '../types';

const RETRY_DELAY_PATTERNS = [/retryDelay"?\s*[:=]\s*"?(\d+(?:\.\d+)?)s/i, /retry in (\d+(?:\.\d+)?)s/i];

export function parseRetryAfterSeconds(value: string | null | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : undefined;
}

export function parseRetryDelayFromMessage(message: string): number | undefined {
  for (const pattern of RETRY_DELAY_PATTERNS) {
    const match = pattern.exec(message);
    if (match?.[1]) {
      return Math.ceil(Number(match[1]) * 1000);
    }
  }
  return undefined;
}

export function mapHttpStatus(
  provider: ProviderName,
  status: number,
  message: string,
  retryAfterMs?: number,
): ProviderError {
  const options = { status, provider, ...(retryAfterMs === undefined ? {} : { retryAfterMs }) };
  if (status === 429) {
    return new ProviderError('rate_limit', message, options);
  }
  if (status === 408) {
    return new ProviderError('timeout', message, options);
  }
  if (status >= 500) {
    return new ProviderError('server', message, options);
  }
  if (status === 401 || status === 403) {
    return new ProviderError('auth', message, options);
  }
  return new ProviderError('invalid', message, options);
}

export function isAbortLike(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

export function combineSignals(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
