import { ApiClientError } from './client';

const GENERIC = 'We could not reach billing. Try again in a moment.';

export function describeBillingError(error: unknown): string {
  if (!(error instanceof ApiClientError)) return GENERIC;
  if (error.code === 'FORBIDDEN') return 'Only the workspace owner can change billing.';
  if (error.code === 'CONFLICT_STALE') return error.message;
  if (error.status === 429) return 'Too many attempts. Try again in a minute.';
  return GENERIC;
}
