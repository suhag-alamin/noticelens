export const MATCH_WEIGHTS_VERSION = 'mw-v1';

export const MATCH_WEIGHTS = {
  semantic: 0.45,
  cpv: 0.25,
  keywords: 0.15,
  value: 0.1,
  country: 0.05,
} as const;

export const MATCH_CONFIG = {
  semFloor: 0.72,
  semCeil: 0.88,
  kwRef: 0.3,
  valueSlack: 2,
  unknownValueFit: 0.5,
  minScore: 25,
  judgeMinScore: 40,
  highScore: 80,
  featureShare: 0.6,
  candidateCap: 400,
  vectorLimit: 200,
  keywordLimit: 200,
  rrfK: 60,
  efSearch: 100,
} as const;

const CPV_PREFIX_LEVELS: Readonly<Record<number, number>> = {
  2: 0.2,
  3: 0.4,
  4: 0.6,
  5: 0.8,
  6: 0.9,
  7: 0.9,
  8: 1,
};
const CENTS_PER_EUR = 100;
const SCORE_SCALE = 100;
const HALF = 0.5;
const SCORE_DECIMALS = 100;

export interface MatchFeatures {
  semantic: number;
  cpv: number;
  country: number;
  value: number;
  keywords: number;
}

export interface FeatureInputs {
  similarity: number | null;
  keywordRank: number;
  profileCpv: readonly string[];
  tenderCpv: readonly string[];
  country: string | null;
  countries: readonly string[];
  valueCents: number | null;
  currency: string | null;
  valueMinEur: number;
  valueMaxEur: number;
}

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function round2(value: number): number {
  return Math.round(value * SCORE_DECIMALS) / SCORE_DECIMALS;
}

function commonPrefixLength(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let length = 0;
  while (length < limit && a[length] === b[length]) length += 1;
  return length;
}

export function cpvOverlap(profileCodes: readonly string[], tenderCodes: readonly string[]): number {
  let best = 0;
  for (const profileCode of profileCodes) {
    for (const tenderCode of tenderCodes) {
      const level = CPV_PREFIX_LEVELS[commonPrefixLength(profileCode, tenderCode)] ?? 0;
      if (level > best) best = level;
    }
  }
  return best;
}

export function valueFit(
  valueCents: number | null,
  currency: string | null,
  valueMinEur: number,
  valueMaxEur: number,
): number {
  if (valueCents === null || currency !== 'EUR') return MATCH_CONFIG.unknownValueFit;
  const eur = valueCents / CENTS_PER_EUR;
  const { valueSlack } = MATCH_CONFIG;
  if (eur > valueMaxEur) {
    const edge = valueMaxEur * valueSlack;
    return edge <= valueMaxEur ? 0 : clamp01((edge - eur) / (edge - valueMaxEur));
  }
  if (eur < valueMinEur) {
    const edge = valueMinEur / valueSlack;
    return edge >= valueMinEur ? 0 : clamp01((eur - edge) / (valueMinEur - edge));
  }
  return 1;
}

export function valueFilterBoundsCents(
  valueMinEur: number,
  valueMaxEur: number,
): { minCents: number; maxCents: number } {
  const { valueSlack } = MATCH_CONFIG;
  return {
    minCents: Math.floor((valueMinEur / valueSlack) * CENTS_PER_EUR),
    maxCents: Math.ceil(valueMaxEur * valueSlack * CENTS_PER_EUR),
  };
}

export function computeFeatures(input: FeatureInputs): MatchFeatures {
  const { semFloor, semCeil, kwRef } = MATCH_CONFIG;
  return {
    semantic:
      input.similarity === null ? 0 : clamp01((input.similarity - semFloor) / (semCeil - semFloor)),
    cpv: cpvOverlap(input.profileCpv, input.tenderCpv),
    country: input.country !== null && input.countries.includes(input.country) ? 1 : 0,
    value: valueFit(input.valueCents, input.currency, input.valueMinEur, input.valueMaxEur),
    keywords: clamp01(input.keywordRank / kwRef),
  };
}

export function featureScore(features: MatchFeatures): number {
  const sum =
    MATCH_WEIGHTS.semantic * clamp01(features.semantic) +
    MATCH_WEIGHTS.cpv * clamp01(features.cpv) +
    MATCH_WEIGHTS.country * clamp01(features.country) +
    MATCH_WEIGHTS.value * clamp01(features.value) +
    MATCH_WEIGHTS.keywords * clamp01(features.keywords);
  return round2(sum * SCORE_SCALE);
}

export function judgeScore(relevant: boolean, confidence: number): number {
  const signed = (relevant ? 1 : -1) * clamp01(confidence);
  return round2(SCORE_SCALE * HALF + signed * SCORE_SCALE * HALF);
}

export function blendScore(feature: number, judge: number | null): number {
  if (judge === null) return feature;
  const { featureShare } = MATCH_CONFIG;
  return round2(featureShare * feature + (1 - featureShare) * judge);
}
