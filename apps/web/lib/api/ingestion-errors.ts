import { ApiClientError } from './client';

const GENERIC = 'We could not reach ingestion. Try again in a moment.';

export function describeIngestionError(error: unknown): string {
  if (!(error instanceof ApiClientError)) return GENERIC;
  if (error.code === 'TWO_FACTOR_REQUIRED')
    return 'Verify your two-factor code to use the admin area.';
  if (error.code === 'FORBIDDEN') return 'Only a platform admin can manage ingestion.';
  if (error.code === 'CONFLICT_STALE' || error.code === 'VALIDATION_FAILED') return error.message;
  if (error.status === 429) return 'Too many attempts. Try again in a minute.';
  return GENERIC;
}
