import { describe, expect, it } from 'vitest';
import { PLAN_SEEDS, buildSeedTenders } from './seed-data';

describe('seed data', () => {
  it('builds 50 tenders with unique publication numbers', () => {
    const tenders = buildSeedTenders();

    expect(tenders).toHaveLength(50);
    expect(new Set(tenders.map((t) => t.publicationNumber)).size).toBe(50);
  });

  it('puts every deadline after its publication date', () => {
    for (const tender of buildSeedTenders()) {
      expect(Date.parse(tender.deadlineAt)).toBeGreaterThan(Date.parse(tender.publishedAt));
    }
  });

  it('defines free, pro and team plans', () => {
    expect(PLAN_SEEDS.map((plan) => plan.code)).toEqual(['free', 'pro', 'team']);
    expect(PLAN_SEEDS.map((plan) => plan.limits['profiles'])).toEqual([1, 3, 10]);
  });
});
