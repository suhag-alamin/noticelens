import { describe, expect, it } from 'vitest';
import { API_ERROR_CODES, ERROR_HTTP_STATUS, apiErrorBodySchema } from './errors';

describe('error codes', () => {
  it('maps every code to an http status', () => {
    for (const code of API_ERROR_CODES) {
      expect(ERROR_HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
    }
    expect(Object.keys(ERROR_HTTP_STATUS).sort()).toEqual([...API_ERROR_CODES].sort());
  });

  it('uses 429 for rate limiting and 500 for internal errors', () => {
    expect(ERROR_HTTP_STATUS.RATE_LIMITED).toBe(429);
    expect(ERROR_HTTP_STATUS.INTERNAL).toBe(500);
  });

  it('parses a valid error body', () => {
    const parsed = apiErrorBodySchema.parse({
      error: { code: 'NOT_FOUND', message: 'missing', requestId: 'r1' },
    });
    expect(parsed.error.code).toBe('NOT_FOUND');
  });

  it('rejects an unknown code', () => {
    const result = apiErrorBodySchema.safeParse({
      error: { code: 'NOPE', message: 'x', requestId: 'r1' },
    });
    expect(result.success).toBe(false);
  });
});
