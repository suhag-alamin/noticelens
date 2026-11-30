import { describe, expect, it } from 'vitest';
import { ApiClientError } from './client';
import { describeAuthError } from './auth-errors';

const err = (status: number, code: string, message = 'server text', retry?: number) =>
  new ApiClientError(status, code, message, 'req_1', retry);

describe('describeAuthError', () => {
  it('uses one message for wrong credentials', () => {
    expect(describeAuthError(err(401, 'INVALID_EMAIL_OR_PASSWORD'))).toBe(
      'Email or password is incorrect.',
    );
  });

  it('reports the wait time when rate limited', () => {
    expect(describeAuthError(err(429, 'ACCOUNT_LOCKED', 'x', 600))).toMatch(/10 minutes/);
    expect(describeAuthError(err(429, 'RATE_LIMITED', 'x', 30))).toMatch(/30 seconds/);
    expect(describeAuthError(err(429, 'RATE_LIMITED'))).toMatch(/try again/i);
  });

  it('explains breached passwords', () => {
    expect(describeAuthError(err(400, 'PASSWORD_BREACHED'))).toMatch(/data breaches/);
  });

  it('explains expired links', () => {
    expect(describeAuthError(err(400, 'INVALID_TOKEN'))).toMatch(/expired/);
  });

  it('explains invalid codes', () => {
    expect(describeAuthError(err(401, 'INVALID_CODE'))).toMatch(/code/);
    expect(describeAuthError(err(401, 'INVALID_BACKUP_CODE'))).toMatch(/backup code/);
  });

  it('falls back to a generic message for unknown failures and never echoes server text', () => {
    const message = describeAuthError(err(500, 'INTERNAL', 'stack trace here'));

    expect(message).not.toContain('stack trace');
    expect(message).toMatch(/try again/i);
  });

  it('handles non api errors', () => {
    expect(describeAuthError(new Error('boom'))).toMatch(/try again/i);
  });
});
