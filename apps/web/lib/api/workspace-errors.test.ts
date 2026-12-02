import { describe, expect, it } from 'vitest';
import { ApiClientError } from './client';
import { describeWorkspaceError } from './workspace-errors';

describe('describeWorkspaceError', () => {
  it.each([
    ['INVITE_INVALID', 'invite'],
    ['NOT_FOUND', 'find'],
    ['FORBIDDEN', 'permission'],
  ])('explains %s', (code, fragment) => {
    const message = describeWorkspaceError(new ApiClientError(400, code, 'raw'));

    expect(message.toLowerCase()).toContain(fragment);
  });

  it('prefers the server message for a conflict', () => {
    const error = new ApiClientError(409, 'CONFLICT_STALE', 'This person is already a member.');

    expect(describeWorkspaceError(error)).toBe('This person is already a member.');
  });

  it('falls back to a generic message for unknown errors', () => {
    expect(describeWorkspaceError(new Error('boom'))).toContain('Try again');
  });
});
