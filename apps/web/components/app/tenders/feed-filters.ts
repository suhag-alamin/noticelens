import type { FeedItemDto, MatchStatus } from '@noticelens/shared';
import { daysUntil } from '@/lib/mock/util';

export type SearchMode = 'keyword' | 'semantic';
export type SortKey = 'score' | 'deadline' | 'published';
export type DeadlineFilter = 'any' | '14' | '30';
export type StatusFilter = MatchStatus | 'all';

export interface FeedFilters {
  q: string;
  mode: SearchMode;
  sort: SortKey;
  minScore: number;
  countries: string[];
  deadline: DeadlineFilter;
  cpv: string;
  valueMin: number | null;
  valueMax: number | null;
  status: StatusFilter;
}

export const DEFAULT_FILTERS: FeedFilters = {
  q: '',
  mode: 'keyword',
  sort: 'score',
  minScore: 0,
  countries: [],
  deadline: 'any',
  cpv: '',
  valueMin: null,
  valueMax: null,
  status: 'all',
};

const SORT_KEYS: readonly SortKey[] = ['score', 'deadline', 'published'];
const STATUS_KEYS: readonly StatusFilter[] = ['all', 'new', 'seen', 'saved', 'dismissed'];

function toNumber(raw: string | null): number | null {
  if (raw === null || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function parseFilters(params: URLSearchParams): FeedFilters {
  const sort = params.get('sort');
  const status = params.get('status');
  const deadline = params.get('deadline');
  return {
    q: params.get('q') ?? '',
    mode: params.get('mode') === 'semantic' ? 'semantic' : 'keyword',
    sort: SORT_KEYS.find((key) => key === sort) ?? 'score',
    minScore: Math.min(100, Math.max(0, toNumber(params.get('min')) ?? 0)),
    countries: params.get('country')?.split(',').filter(Boolean) ?? [],
    deadline: deadline === '14' || deadline === '30' ? deadline : 'any',
    cpv: params.get('cpv') ?? '',
    valueMin: toNumber(params.get('vmin')),
    valueMax: toNumber(params.get('vmax')),
    status: STATUS_KEYS.find((key) => key === status) ?? 'all',
  };
}

export function toParams(filters: FeedFilters, keep: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  const state = keep.get('state');
  if (state) next.set('state', state);
  if (filters.q) next.set('q', filters.q);
  if (filters.mode !== DEFAULT_FILTERS.mode) next.set('mode', filters.mode);
  if (filters.sort !== DEFAULT_FILTERS.sort) next.set('sort', filters.sort);
  if (filters.minScore > 0) next.set('min', String(filters.minScore));
  if (filters.countries.length > 0) next.set('country', filters.countries.join(','));
  if (filters.deadline !== 'any') next.set('deadline', filters.deadline);
  if (filters.cpv) next.set('cpv', filters.cpv);
  if (filters.valueMin !== null) next.set('vmin', String(filters.valueMin));
  if (filters.valueMax !== null) next.set('vmax', String(filters.valueMax));
  if (filters.status !== 'all') next.set('status', filters.status);
  return next;
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2);
}

function matchesQuery(item: FeedItemDto, q: string, mode: SearchMode): boolean {
  const query = q.trim().toLowerCase();
  if (!query) return true;
  const haystack = [
    item.tender.title,
    item.tender.titleOriginal,
    item.tender.buyer.name,
    item.tender.summary ?? '',
    ...item.tender.cpv.map((cpv) => `${cpv.code} ${cpv.label}`),
  ]
    .join(' ')
    .toLowerCase();
  if (mode === 'keyword') return haystack.includes(query);
  const haystackWords = new Set(words(haystack));
  return words(query).some((word) =>
    [...haystackWords].some((entry) => entry.startsWith(word.slice(0, 5))),
  );
}

export function applyFilters(
  items: readonly FeedItemDto[],
  filters: FeedFilters,
  statusOf: (item: FeedItemDto) => MatchStatus,
): FeedItemDto[] {
  const filtered = items.filter((item) => {
    const status = statusOf(item);
    if (filters.status === 'all' ? status === 'dismissed' : status !== filters.status) return false;
    if (item.match.score < filters.minScore) return false;
    if (filters.countries.length > 0 && !filters.countries.includes(item.tender.buyer.country))
      return false;
    const days = daysUntil(item.tender.deadline);
    if (filters.deadline !== 'any' && days > Number(filters.deadline)) return false;
    if (filters.cpv && !item.tender.cpv.some((cpv) => cpv.code.startsWith(filters.cpv)))
      return false;
    const value = item.tender.valueEur;
    if (filters.valueMin !== null && (value === null || value < filters.valueMin)) return false;
    if (filters.valueMax !== null && (value === null || value > filters.valueMax)) return false;
    return matchesQuery(item, filters.q, filters.mode);
  });
  return [...filtered].sort((a, b) => {
    if (filters.sort === 'deadline')
      return daysUntil(a.tender.deadline) - daysUntil(b.tender.deadline);
    if (filters.sort === 'published')
      return b.tender.publishedAt.localeCompare(a.tender.publishedAt);
    return b.match.score - a.match.score;
  });
}

export function countActiveFilters(filters: FeedFilters): number {
  return [
    filters.minScore > 0,
    filters.countries.length > 0,
    filters.deadline !== 'any',
    filters.cpv !== '',
    filters.valueMin !== null,
    filters.valueMax !== null,
    filters.status !== 'all',
  ].filter(Boolean).length;
}
