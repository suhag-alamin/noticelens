import { ApiClientError } from './client';

const GENERIC = 'We could not complete that request. Try again in a moment.';

const MESSAGES: Record<string, string> = {
  PLAN_LIMIT_REACHED: 'Your plan has no free company profiles. Upgrade to add more.',
  CONFLICT_STALE: 'This profile changed somewhere else. Reload it and try again.',
  NOT_FOUND: 'We could not find that. It may have been removed.',
  FORBIDDEN: 'You do not have permission to do that.',
  VALIDATION_FAILED: 'Check the highlighted fields and try again.',
  UNAUTHENTICATED: 'Your session has expired. Log in again.',
  LLM_UNAVAILABLE: 'The assistant is busy. Fill in the profile manually or try again shortly.',
};

const JOB_MESSAGES: Record<string, string> = {
  TOO_MANY_PAGES: 'This document has more than 50 pages. Upload a shorter one or paste the text.',
  EMPTY: 'We found no text in this document. It may be a scanned image, so paste the text instead.',
  UNREADABLE: 'We could not read this document. Try another file or paste the text.',
  TIMEOUT: 'Reading this document took too long. Try a smaller file or paste the text.',
  FILE_NOT_FOUND: 'The uploaded file is no longer available. Upload it again.',
};

export function describeProfileError(error: unknown): string {
  if (!(error instanceof ApiClientError)) return GENERIC;
  if (error.code === 'UPLOAD_INVALID') return error.message;
  if (error.status === 429 || error.code === 'RATE_LIMITED') {
    return 'Too many requests. Try again in a minute.';
  }
  return MESSAGES[error.code] ?? GENERIC;
}

export function describeJobError(error: { code: string; message: string }): string {
  return JOB_MESSAGES[error.code] ?? (error.message || GENERIC);
}
