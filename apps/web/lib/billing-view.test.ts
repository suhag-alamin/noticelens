import type { BillingSummaryDto } from '@tenderlens/shared';
import { describe, expect, it } from 'vitest';
import { formatPrice, isPaid, parsePaidPlan, usagePercent, usageRows } from './billing-view';

const SUMMARY: BillingSummaryDto = {
  plan: 'free',
  planName: 'Free',
  priceCents: 0,
  status: 'active',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  hasCustomer: false,
  seats: { used: 1, limit: 1 },
  usage: [
    { metric: 'chat_questions', used: 4, limit: 10, periodStart: '2026-12-02' },
    { metric: 'bid_assist', used: 2, limit: null, periodStart: '2026-12-01' },
  ],
};

describe('usageRows', () => {
  it('puts seats first and labels each metric', () => {
    const rows = usageRows(SUMMARY);

    expect(rows.map((row) => row.label)).toEqual([
      'Seats',
      'Ask this tender questions',
      'Bid/no-bid assistant',
    ]);
    expect(rows[1]).toMatchObject({ used: 4, limit: 10, period: 'today' });
  });
});

describe('usagePercent', () => {
  it('rounds the share of the limit used', () => {
    expect(usagePercent({ key: 'a', label: 'a', period: 'p', used: 1, limit: 3 })).toBe(33);
  });

  it('caps at 100 and returns 0 for unlimited', () => {
    expect(usagePercent({ key: 'a', label: 'a', period: 'p', used: 12, limit: 10 })).toBe(100);
    expect(usagePercent({ key: 'a', label: 'a', period: 'p', used: 12, limit: null })).toBe(0);
  });
});

describe('plan helpers', () => {
  it('detects paid plans', () => {
    expect(isPaid(SUMMARY)).toBe(false);
    expect(isPaid({ ...SUMMARY, plan: 'pro' })).toBe(true);
  });

  it('parses only paid plan codes', () => {
    expect(parsePaidPlan('pro')).toBe('pro');
    expect(parsePaidPlan('free')).toBeNull();
    expect(parsePaidPlan(null)).toBeNull();
  });

  it('formats cents as euros', () => {
    expect(formatPrice(2900)).toBe('EUR 29');
  });
});
