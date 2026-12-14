import type { FeedFilters } from '@/components/app/tenders/feed-filters';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const CPV_PREFIX = /^[0-9]{2,8}$/;
export const FEED_PAGE_SIZE = 20;

export function daysLeft(deadline: string, now: Date = new Date()): number | null {
  if (deadline === '') return null;
  const time = new Date(deadline).getTime();
  return Number.isNaN(time) ? null : Math.ceil((time - now.getTime()) / MS_PER_DAY);
}

export function toFeedQuery(
  filters: FeedFilters,
  profileId: string,
  now: Date = new Date(),
): URLSearchParams {
  const params = new URLSearchParams({ profileId, sort: filters.sort, limit: String(FEED_PAGE_SIZE) });
  const q = filters.q.trim();
  if (q) {
    params.set('q', q);
    params.set('mode', filters.mode);
  }
  if (filters.minScore > 0) params.set('minScore', String(filters.minScore));
  if (filters.countries.length > 0) params.set('country', filters.countries.join(','));
  if (CPV_PREFIX.test(filters.cpv)) params.set('cpv', filters.cpv);
  if (filters.valueMin !== null) params.set('valueMin', String(filters.valueMin));
  if (filters.valueMax !== null) params.set('valueMax', String(filters.valueMax));
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.deadline !== 'any') {
    params.set('deadlineBefore', new Date(now.getTime() + Number(filters.deadline) * MS_PER_DAY).toISOString());
  }
  return params;
}
