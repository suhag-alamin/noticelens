import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, parseFilters, toParams } from './feed-filters';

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
