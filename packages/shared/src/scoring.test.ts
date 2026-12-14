import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MATCH_CONFIG,
  MATCH_WEIGHTS,
  blendScore,
  computeFeatures,
  cpvOverlap,
  featureScore,
  judgeScore,
  valueFit,
  valueFilterBoundsCents,
  type FeatureInputs,
  type MatchFeatures,
} from './scoring';

const unit = fc.double({ min: 0, max: 1, noNaN: true });
const features = fc.record({
  semantic: unit,
  cpv: unit,
  country: unit,
  value: unit,
  keywords: unit,
});
const cpvCode = fc.stringMatching(/^[0-9]{8}$/);
const RANGE = { minEur: 50_000, maxEur: 300_000 };

function baseInputs(patch: Partial<FeatureInputs> = {}): FeatureInputs {
  return {
    similarity: 0.8,
    keywordRank: 0.1,
    profileCpv: ['72000000'],
    tenderCpv: ['72212000'],
    country: 'DE',
    countries: ['DE'],
    valueCents: 10_000_000,
    currency: 'EUR',
    valueMinEur: RANGE.minEur,
    valueMaxEur: RANGE.maxEur,
    ...patch,
  };
}

describe('weights', () => {
  it('are non-negative and sum to one', () => {
    const values = Object.values(MATCH_WEIGHTS);
    expect(values.every((weight) => weight >= 0)).toBe(true);
    expect(values.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 10);
  });
});

describe('featureScore', () => {
  it('stays within 0 and 100', () => {
    fc.assert(
      fc.property(features, (input) => {
        const score = featureScore(input);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      }),
    );
  });

  it('maps all zeros to 0 and all ones to 100', () => {
    expect(featureScore({ semantic: 0, cpv: 0, country: 0, value: 0, keywords: 0 })).toBe(0);
    expect(featureScore({ semantic: 1, cpv: 1, country: 1, value: 1, keywords: 1 })).toBe(100);
  });

  it.each(['semantic', 'cpv', 'country', 'value', 'keywords'] as const)(
    'never decreases when %s grows',
    (key) => {
      fc.assert(
        fc.property(features, unit, unit, (input, a, b) => {
          const low: MatchFeatures = { ...input, [key]: Math.min(a, b) };
          const high: MatchFeatures = { ...input, [key]: Math.max(a, b) };
          expect(featureScore(high)).toBeGreaterThanOrEqual(featureScore(low));
        }),
      );
    },
  );

  it('is deterministic', () => {
    fc.assert(
      fc.property(features, (input) => {
        expect(featureScore(input)).toBe(featureScore({ ...input }));
      }),
    );
  });
});

describe('cpvOverlap', () => {
  it('scores by common prefix length', () => {
    expect(cpvOverlap(['72212000'], ['72212000'])).toBe(1);
    expect(cpvOverlap(['72212000'], ['72212100'])).toBe(0.8);
    expect(cpvOverlap(['72212000'], ['72213000'])).toBe(0.6);
    expect(cpvOverlap(['72212000'], ['72220000'])).toBe(0.4);
    expect(cpvOverlap(['72212000'], ['72000000'])).toBe(0.2);
    expect(cpvOverlap(['72212000'], ['45000000'])).toBe(0);
  });

  it('is zero when either side has no codes', () => {
    expect(cpvOverlap([], ['72212000'])).toBe(0);
    expect(cpvOverlap(['72212000'], [])).toBe(0);
  });

  it('is symmetric and bounded', () => {
    fc.assert(
      fc.property(fc.array(cpvCode, { maxLength: 5 }), fc.array(cpvCode, { maxLength: 5 }), (a, b) => {
        const score = cpvOverlap(a, b);
        expect(score).toBe(cpvOverlap(b, a));
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('never decreases as the shared prefix grows', () => {
    fc.assert(
      fc.property(cpvCode, fc.integer({ min: 0, max: 7 }), (code, keep) => {
        const shorter = code.slice(0, keep) + (code[keep] === '9' ? '8' : '9').repeat(8 - keep);
        const longer = code.slice(0, keep + 1) + '9'.repeat(7 - keep);
        expect(cpvOverlap([code], [longer])).toBeGreaterThanOrEqual(cpvOverlap([code], [shorter]));
      }),
    );
  });
});

describe('valueFit', () => {
  it('is 0.5 when the value is unknown or not in euro', () => {
    expect(valueFit(null, 'EUR', RANGE.minEur, RANGE.maxEur)).toBe(0.5);
    expect(valueFit(1_000_000, 'PLN', RANGE.minEur, RANGE.maxEur)).toBe(0.5);
    expect(valueFit(1_000_000, null, RANGE.minEur, RANGE.maxEur)).toBe(0.5);
  });

  it('is 1 inside the range', () => {
    expect(valueFit(100_000_00, 'EUR', RANGE.minEur, RANGE.maxEur)).toBe(1);
    expect(valueFit(RANGE.minEur * 100, 'EUR', RANGE.minEur, RANGE.maxEur)).toBe(1);
    expect(valueFit(RANGE.maxEur * 100, 'EUR', RANGE.minEur, RANGE.maxEur)).toBe(1);
  });

  it('decays to 0 at the slack edges', () => {
    const { valueSlack } = MATCH_CONFIG;
    expect(valueFit((RANGE.maxEur * valueSlack) * 100, 'EUR', RANGE.minEur, RANGE.maxEur)).toBe(0);
    expect(valueFit((RANGE.minEur / valueSlack) * 100, 'EUR', RANGE.minEur, RANGE.maxEur)).toBe(0);
    expect(valueFit(RANGE.maxEur * 1.5 * 100, 'EUR', RANGE.minEur, RANGE.maxEur)).toBeCloseTo(0.5, 5);
  });

  it('never increases when moving away from the range', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5_000_000_000 }),
        fc.integer({ min: 1, max: 5_000_000_000 }),
        (a, b) => {
          const near = Math.min(a, b);
          const far = Math.max(a, b);
          const maxCents = RANGE.maxEur * 100;
          if (near < maxCents) return;
          expect(valueFit(far, 'EUR', RANGE.minEur, RANGE.maxEur)).toBeLessThanOrEqual(
            valueFit(near, 'EUR', RANGE.minEur, RANGE.maxEur),
          );
        },
      ),
    );
  });

  it('computes the widened filter bounds in cents', () => {
    expect(valueFilterBoundsCents(RANGE.minEur, RANGE.maxEur)).toEqual({
      minCents: (RANGE.minEur / MATCH_CONFIG.valueSlack) * 100,
      maxCents: RANGE.maxEur * MATCH_CONFIG.valueSlack * 100,
    });
  });
});

describe('computeFeatures', () => {
  it('rescales similarity between the floor and the ceiling', () => {
    const { semFloor, semCeil } = MATCH_CONFIG;
    expect(computeFeatures(baseInputs({ similarity: semFloor - 0.1 })).semantic).toBe(0);
    expect(computeFeatures(baseInputs({ similarity: semCeil + 0.05 })).semantic).toBe(1);
    expect(computeFeatures(baseInputs({ similarity: (semFloor + semCeil) / 2 })).semantic).toBeCloseTo(
      0.5,
      5,
    );
    expect(computeFeatures(baseInputs({ similarity: null })).semantic).toBe(0);
  });

  it('saturates the keyword rank at the reference', () => {
    expect(computeFeatures(baseInputs({ keywordRank: 0 })).keywords).toBe(0);
    expect(computeFeatures(baseInputs({ keywordRank: 0.99 })).keywords).toBe(1);
  });

  it('scores country membership', () => {
    expect(computeFeatures(baseInputs()).country).toBe(1);
    expect(computeFeatures(baseInputs({ country: 'FR' })).country).toBe(0);
    expect(computeFeatures(baseInputs({ country: null })).country).toBe(0);
  });

  it('keeps every feature within 0 and 1', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 2, noNaN: true }),
        fc.double({ min: 0, max: 5, noNaN: true }),
        (similarity, keywordRank) => {
          const result = computeFeatures(baseInputs({ similarity, keywordRank }));
          for (const value of Object.values(result)) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(1);
          }
        },
      ),
    );
  });
});

describe('judge blend', () => {
  it('maps verdict and confidence to 0 through 100', () => {
    expect(judgeScore(true, 1)).toBe(100);
    expect(judgeScore(true, 0)).toBe(50);
    expect(judgeScore(false, 0)).toBe(50);
    expect(judgeScore(false, 1)).toBe(0);
    expect(judgeScore(true, 0.8)).toBe(90);
  });

  it('uses the feature score alone without a judgement', () => {
    expect(blendScore(63.25, null)).toBe(63.25);
  });

  it('blends 0.6 feature and 0.4 judge', () => {
    expect(blendScore(70, 90)).toBe(78);
    expect(blendScore(0, 100)).toBe(40);
  });

  it('stays within 0 and 100', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0, max: 100, noNaN: true }),
        (feature, judge) => {
          const score = blendScore(feature, judge);
          expect(score).toBeGreaterThanOrEqual(0);
          expect(score).toBeLessThanOrEqual(100);
        },
      ),
    );
  });
});
