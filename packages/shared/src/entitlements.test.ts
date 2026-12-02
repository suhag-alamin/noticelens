import { describe, expect, it } from 'vitest';
import {
  ENTITLEMENT_METRICS,
  entitlementCacheKey,
  limitFor,
  periodStartFor,
  planLimitsSchema,
  stripeEventJobKey,
} from './entitlements';

const FREE = {
  profiles: 1,
  seats: 1,
  alerts: 3,
  askPerDay: 10,
  bidAssistPerMonth: 3,
  pipeline: false,
  insights: 'basic',
};

describe('periodStartFor', () => {
  const now = new Date('2026-12-02T23:59:59Z');

  it('returns the UTC day for daily metrics', () => {
    expect(periodStartFor('chat_questions', now)).toBe('2026-12-02');
  });

  it('returns the first of the UTC month for monthly metrics', () => {
    expect(periodStartFor('bid_assist', now)).toBe('2026-12-01');
  });

  it('returns a fixed date for lifetime metrics', () => {
    expect(periodStartFor('alerts', now)).toBe('1970-01-01');
  });
});

describe('planLimitsSchema', () => {
  it('accepts the seeded free plan limits', () => {
    expect(planLimitsSchema.parse(FREE)).toEqual(FREE);
  });

  it('accepts null as unlimited', () => {
    const parsed = planLimitsSchema.parse({ ...FREE, alerts: null, bidAssistPerMonth: null });
    expect(parsed.alerts).toBeNull();
  });

  it('rejects negative limits', () => {
    expect(() => planLimitsSchema.parse({ ...FREE, seats: -1 })).toThrow();
  });
});

describe('limitFor', () => {
  const limits = planLimitsSchema.parse({ ...FREE, bidAssistPerMonth: null });

  it('maps each metric to its plan limit', () => {
    expect(limitFor(limits, 'chat_questions')).toBe(10);
    expect(limitFor(limits, 'alerts')).toBe(3);
  });

  it('returns null for unlimited metrics', () => {
    expect(limitFor(limits, 'bid_assist')).toBeNull();
  });

  it('covers every metric', () => {
    for (const metric of ENTITLEMENT_METRICS) {
      expect(() => limitFor(limits, metric)).not.toThrow();
    }
  });
});

describe('stripeEventJobKey', () => {
  it('builds a deterministic key that is a valid job key', () => {
    expect(stripeEventJobKey('evt_1Abc')).toBe('stripe-evt_1Abc');
  });
});

describe('entitlementCacheKey', () => {
  it('scopes the key by prefix and workspace', () => {
    expect(entitlementCacheKey('tl', 'ws-1')).toBe('tl:entitlements:ws-1');
  });
});
