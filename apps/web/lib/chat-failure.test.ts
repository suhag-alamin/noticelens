import { describe, expect, it } from 'vitest';
import { ApiClientError } from './api/client';
import { toChatFailure } from './chat-failure';

describe('toChatFailure', () => {
  it('maps plan limit, rate limit and unavailable errors', () => {
    expect(toChatFailure(new ApiClientError(402, 'PLAN_LIMIT_REACHED', 'x')).kind).toBe('plan_limit');
    const limited = toChatFailure(new ApiClientError(429, 'RATE_LIMITED', 'x', undefined, 7));
    expect(limited).toMatchObject({ kind: 'rate_limited', retryAfterSeconds: 7 });
    expect(toChatFailure(new ApiClientError(503, 'LLM_UNAVAILABLE', 'x')).kind).toBe('unavailable');
  });

  it('falls back for anything else', () => {
    expect(toChatFailure(new Error('boom')).kind).toBe('other');
    expect(toChatFailure(new ApiClientError(500, 'INTERNAL', 'x')).kind).toBe('other');
  });
});
