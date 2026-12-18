import { MOCK_NOW } from '@/lib/mock/util';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()] ?? ''} ${date.getUTCFullYear()}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  return `${formatDate(iso)}, ${hours}:${minutes} UTC`;
}

export function formatEurFull(value: number | null): string {
  return value === null ? 'Not stated' : `EUR ${value.toLocaleString('en-GB')}`;
}

export function formatEurCompact(value: number | null): string {
  if (value === null) return 'n/s';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return `${Math.round(value / 1000)}k`;
}

export function formatNumber(value: number): string {
  return value.toLocaleString('en-GB');
}

export function formatRelative(iso: string, now: Date = MOCK_NOW): string {
  const diff = now.getTime() - new Date(iso).getTime();
  if (diff < MINUTE_MS) return 'just now';
  if (diff < HOUR_MS) return `${Math.round(diff / MINUTE_MS)} min ago`;
  if (diff < DAY_MS) return `${Math.round(diff / HOUR_MS)} h ago`;
  const days = Math.round(diff / DAY_MS);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function dayBucket(
  iso: string,
  now: Date = MOCK_NOW,
): 'Today' | 'Yesterday' | 'Earlier this week' | 'Older' {
  const days = (now.getTime() - new Date(iso).getTime()) / DAY_MS;
  if (days < 1) return 'Today';
  if (days < 2) return 'Yesterday';
  if (days < 7) return 'Earlier this week';
  return 'Older';
}

export function stageLabel(stage: string): string {
  if (stage === 'no-bid' || stage === 'no_bid') return 'No-bid';
  return stage.charAt(0).toUpperCase() + stage.slice(1);
}
