import type { DetailRequirementDto } from '@noticelens/shared';
import { describe, expect, it } from 'vitest';
import { countRequirements, daysLeft, isPlanLimitError, validateDecision } from './detail-view';

function requirement(state: DetailRequirementDto['state']): DetailRequirementDto {
  return {
    id: String(Math.random()),
    text: 'x',
    category: 'other',
    mandatory: true,
    quote: 'x',
    passageId: null,
    state,
    note: null,
  };
}

describe('detail view model', () => {
  it('counts requirements by state and ignores unchecked ones', () => {
    const counts = countRequirements([
      requirement('met'),
      requirement('met'),
      requirement('unclear'),
      requirement('not-met'),
      requirement(null),
    ]);

    expect(counts).toEqual({ met: 2, unclear: 1, notMet: 1 });
  });

  it('recognises the plan limit error code', () => {
    expect(isPlanLimitError({ code: 'PLAN_LIMIT_REACHED' })).toBe(true);
    expect(isPlanLimitError({ code: 'NOT_FOUND' })).toBe(false);
    expect(isPlanLimitError(null)).toBe(false);
  });

  it('requires a decision and a short reason', () => {
    expect(validateDecision(null, 'long enough')).not.toBeNull();
    expect(validateDecision('bid', 'no')).not.toBeNull();
    expect(validateDecision('bid', 'Strong fit')).toBeNull();
  });

  it('rounds the days left up', () => {
    const now = Date.parse('2026-12-01T00:00:00Z');

    expect(daysLeft('2026-12-03T12:00:00Z', now)).toBe(3);
    expect(daysLeft('2026-11-30T00:00:00Z', now)).toBe(-1);
  });
});
