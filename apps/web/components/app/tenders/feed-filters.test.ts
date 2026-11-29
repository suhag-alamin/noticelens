import { describe, expect, it } from 'vitest';
import { getFeed } from '@/lib/mock/matches';
import { applyFilters, DEFAULT_FILTERS, parseFilters, toParams } from './feed-filters';

const feed = getFeed('p1');
const statusOf = (item: (typeof feed)[number]) => item.match.status;

describe('parseFilters and toParams', () => {
  it('round-trips non-default filters through the URL', () => {
    const filters = {
      ...DEFAULT_FILTERS,
      q: 'portal',
      mode: 'semantic' as const,
      minScore: 60,
      countries: ['DE', 'NL'],
      deadline: '14' as const,
    };

    const parsed = parseFilters(toParams(filters, new URLSearchParams()));

    expect(parsed).toEqual(filters);
  });

  it('falls back to defaults for invalid values', () => {
    const parsed = parseFilters(new URLSearchParams('sort=nonsense&min=abc&deadline=99&status=x'));

    expect(parsed).toEqual(DEFAULT_FILTERS);
  });

  it('keeps the forced state parameter', () => {
    const params = toParams(DEFAULT_FILTERS, new URLSearchParams('state=error'));

    expect(params.get('state')).toBe('error');
  });
});

describe('applyFilters', () => {
  it('hides dismissed tenders unless the status filter asks for them', () => {
    const open = applyFilters(feed, DEFAULT_FILTERS, statusOf);
    const dismissed = applyFilters(feed, { ...DEFAULT_FILTERS, status: 'dismissed' }, statusOf);

    expect(open.some((item) => item.match.status === 'dismissed')).toBe(false);
    expect(dismissed.every((item) => item.match.status === 'dismissed')).toBe(true);
  });

  it('sorts by score descending by default', () => {
    const scores = applyFilters(feed, DEFAULT_FILTERS, statusOf).map((item) => item.match.score);

    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('filters by minimum score and country', () => {
    const result = applyFilters(
      feed,
      { ...DEFAULT_FILTERS, minScore: 80, countries: ['DE'] },
      statusOf,
    );

    expect(result.length).toBeGreaterThan(0);
    expect(
      result.every((item) => item.match.score >= 80 && item.tender.buyer.country === 'DE'),
    ).toBe(true);
  });

  it('keyword search needs the exact phrase while semantic search matches any word', () => {
    const keyword = applyFilters(
      feed,
      { ...DEFAULT_FILTERS, q: 'accessibility portal websites' },
      statusOf,
    );
    const semantic = applyFilters(
      feed,
      { ...DEFAULT_FILTERS, q: 'accessibility portal websites', mode: 'semantic' },
      statusOf,
    );

    expect(semantic.length).toBeGreaterThan(keyword.length);
  });

  it('returns an empty list when nothing matches', () => {
    expect(applyFilters(feed, { ...DEFAULT_FILTERS, q: 'zzzz-no-such-notice' }, statusOf)).toEqual(
      [],
    );
  });
});
