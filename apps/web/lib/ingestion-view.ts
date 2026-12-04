import { MAX_BACKFILL_DAYS, type IngestRunStatus, type PipelineState } from '@noticelens/shared';

const SECOND_MS = 1_000;
const MINUTE_SECONDS = 60;
const DAY_MS = 86_400_000;

export type BadgeVariant = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export const RUN_STATUS_BADGE: Record<IngestRunStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: 'Pending', variant: 'neutral' },
  running: { label: 'Running', variant: 'accent' },
  succeeded: { label: 'Succeeded', variant: 'success' },
  partial: { label: 'Partial', variant: 'warning' },
  failed: { label: 'Failed', variant: 'danger' },
};

export const PIPELINE_STATE_LABEL: Record<PipelineState, string> = {
  fetched: 'Fetched',
  translated: 'Translated',
  embedded: 'Embedded',
  summarized: 'Summarized',
  matched: 'Matched',
  failed: 'Failed',
};

export function formatDuration(ms: number | null): string {
  if (ms === null) return 'Running';
  if (ms < SECOND_MS) return 'under 1 s';
  const totalSeconds = Math.round(ms / SECOND_MS);
  if (totalSeconds < MINUTE_SECONDS) return `${totalSeconds} s`;
  const minutes = Math.floor(totalSeconds / MINUTE_SECONDS);
  const seconds = totalSeconds % MINUTE_SECONDS;
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}

export function validateBackfillRange(from: string, to: string, today: string): string | undefined {
  if (!from || !to) return 'Choose both dates.';
  if (to < from) return 'The end date must not be before the start date.';
  if (to > today) return 'The end date cannot be in the future.';
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
  if (days > MAX_BACKFILL_DAYS)
    return `Backfill is limited to ${MAX_BACKFILL_DAYS} days at a time.`;
  return undefined;
}
