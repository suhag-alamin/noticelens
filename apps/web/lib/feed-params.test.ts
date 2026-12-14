import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS } from '@/components/app/tenders/feed-filters';
import { daysLeft, toFeedQuery } from './feed-params';

const NOW = new Date('2026-12-14T00:00:00Z');

describe('toFeedQuery', () => {
  it('sends only the profile, sort and page size for default filters', () => {
    expect(toFeedQuery(DEFAULT_FILTERS, 'p1', NOW).toString()).toBe('profileId=p1&sort=score&limit=20');
  });

  it('maps every filter to the API names', () => {
    const query = toFeedQuery(
      {
        ...DEFAULT_FILTERS,
        q: ' web portal ',
        mode: 'semantic',
        sort: 'deadline',
        minScore: 60,
        countries: ['DE', 'AT'],
        cpv: '72',
        valueMin: 1000,
        valueMax: 5000,
        status: 'saved',
        deadline: '14',
      },
      'p1',
      NOW,
    );

    expect(Object.fromEntries(query)).toEqual({
      profileId: 'p1',
      sort: 'deadline',
      limit: '20',
      q: 'web portal',
      mode: 'semantic',
      minScore: '60',
      country: 'DE,AT',
      cpv: '72',
      valueMin: '1000',
      valueMax: '5000',
      status: 'saved',
      deadlineBefore: '2026-12-28T00:00:00.000Z',
    });
  });

  it('drops a CPV filter the API would reject and an empty search', () => {
    const query = toFeedQuery({ ...DEFAULT_FILTERS, cpv: 'soft', q: '   ' }, 'p1', NOW);

    expect(query.has('cpv')).toBe(false);
    expect(query.has('q')).toBe(false);
    expect(query.has('mode')).toBe(false);
  });
});

describe('daysLeft', () => {
  it('counts days from now and tolerates a missing deadline', () => {
    expect(daysLeft('2026-12-17T00:00:00Z', NOW)).toBe(3);
    expect(daysLeft('2026-12-13T00:00:00Z', NOW)).toBe(-1);
    expect(daysLeft('', NOW)).toBeNull();
    expect(daysLeft('nonsense', NOW)).toBeNull();
  });
});
