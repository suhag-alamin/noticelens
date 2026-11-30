import { ApiClientError } from './client';

const SECONDS_PER_MINUTE = 60;
const GENERIC = 'We could not complete that request. Try again in a moment.';

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Email or password is incorrect.',
  PASSWORD_BREACHED: 'This password appears in known data breaches. Choose a different one.',
  INVALID_TOKEN: 'This link is invalid or has expired. Request a new one.',
  SESSION_EXPIRED: 'Your session has expired. Log in again.',
  NAME_TOO_LONG: 'Use a shorter name.',
  INVALID_CODE: 'That code is not valid or has expired. Enter the newest code.',
  INVALID_BACKUP_CODE: 'That backup code is not valid or was already used.',
  INVALID_PASSWORD: 'That password is not correct.',
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: 'Too many wrong codes. Log in again to get a new challenge.',
  INVALID_TWO_FACTOR_COOKIE: 'Your verification step expired. Log in again.',
  FORBIDDEN: 'This request was blocked. Reload the page and try again.',
};

function waitHint(seconds: number | undefined): string {
  if (!seconds) return 'Too many attempts. Try again later.';
  if (seconds >= SECONDS_PER_MINUTE) {
    const minutes = Math.ceil(seconds / SECONDS_PER_MINUTE);
    return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
  }
  return `Too many attempts. Try again in ${seconds} seconds.`;
}

export function describeAuthError(error: unknown): string {
  if (!(error instanceof ApiClientError)) return GENERIC;
  if (error.status === 429 || error.code === 'RATE_LIMITED' || error.code === 'ACCOUNT_LOCKED') {
    return waitHint(error.retryAfterSeconds);
  }
  return MESSAGES[error.code] ?? GENERIC;
}
