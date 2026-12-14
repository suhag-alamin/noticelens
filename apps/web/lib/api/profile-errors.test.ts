import { describe, expect, it } from 'vitest';
import { ApiClientError } from './client';
import { describeJobError, describeProfileError } from './profile-errors';

describe('describeProfileError', () => {
  it('explains a plan limit', () => {
    const error = new ApiClientError(402, 'PLAN_LIMIT_REACHED', 'limit');
    expect(describeProfileError(error)).toContain('plan');
  });

  it('passes through upload validation messages', () => {
    const error = new ApiClientError(422, 'UPLOAD_INVALID', 'Upload a PDF or DOCX file.');
    expect(describeProfileError(error)).toBe('Upload a PDF or DOCX file.');
  });

  it('asks the user to reload after a stale save', () => {
    const error = new ApiClientError(409, 'CONFLICT_STALE', 'stale');
    expect(describeProfileError(error)).toContain('changed');
  });

  it('mentions rate limits', () => {
    expect(describeProfileError(new ApiClientError(429, 'RATE_LIMITED', 'x'))).toContain('Too many');
  });

  it('falls back for unknown errors', () => {
    expect(describeProfileError(new Error('boom'))).toContain('Try again');
  });
});

describe('describeJobError', () => {
  it('maps extraction failure codes to guidance', () => {
    expect(describeJobError({ code: 'TOO_MANY_PAGES', message: 'x' })).toContain('50 pages');
    expect(describeJobError({ code: 'EMPTY', message: 'x' })).toContain('scanned');
  });

  it('uses the server message for unknown codes', () => {
    expect(describeJobError({ code: 'OTHER', message: 'Custom message.' })).toBe('Custom message.');
  });
});
