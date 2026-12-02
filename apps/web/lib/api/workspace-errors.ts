import { ApiClientError } from './client';

const GENERIC = 'We could not complete that request. Try again in a moment.';

const MESSAGES: Record<string, string> = {
  INVITE_INVALID: 'This invite is invalid, expired or meant for a different email address.',
  NOT_FOUND: 'We could not find that. It may have been removed.',
  FORBIDDEN: 'You do not have permission to do that.',
  VALIDATION_FAILED: 'Check the highlighted fields and try again.',
  UNAUTHENTICATED: 'Your session has expired. Log in again.',
};

export function describeWorkspaceError(error: unknown): string {
  if (!(error instanceof ApiClientError)) return GENERIC;
  if (error.code === 'CONFLICT_STALE') return error.message;
  if (error.status === 429 || error.code === 'RATE_LIMITED') {
    return 'Too many attempts. Try again in a minute.';
  }
  return MESSAGES[error.code] ?? GENERIC;
}
