import {
  storedFeaturesSchema,
  storedJudgeSchema,
  tenderSummaryOutputSchema,
  type FeedItemDto,
  type TenderDto,
  type MatchStatus,
  type TenderLanguage,
} from '@noticelens/shared';
import type { FeedRow } from './feed-sql';
import type { TenderRow } from './tender-row';

const LANGUAGES: readonly TenderLanguage[] = ['de', 'nl', 'fr', 'it', 'es', 'pl', 'en'];
const CENTS_PER_EUR = 100;
const PERCENT = 100;

function toLanguage(code: string | null): TenderLanguage {
  return LANGUAGES.find((language) => language === code?.toLowerCase()) ?? 'en';
}

function describeCriteria(
  criteria: ReadonlyArray<{ name: string; weight: number | null }>,
): string | null {
  if (criteria.length === 0) return null;
  return criteria
    .map((entry) => (entry.weight === null ? entry.name : `${entry.name} ${entry.weight}%`))
    .join(', ');
}

export function toBreakdown(features: unknown) {
  const parsed = storedFeaturesSchema.safeParse(features);
  const value = parsed.success
    ? parsed.data
    : { semantic: 0, cpv: 0, country: 0, value: 0, keywords: 0 };
  return {
    semantic: Math.round(value.semantic * PERCENT),
    cpv: Math.round(value.cpv * PERCENT),
    country: Math.round(value.country * PERCENT),
    value: Math.round(value.value * PERCENT),
    keywords: Math.round(value.keywords * PERCENT),
  };
}

export function toTenderDto(row: TenderRow): TenderDto {
  const summary = tenderSummaryOutputSchema.safeParse(row.summary);
  const isEuro = row.currency === 'EUR' && row.valueCents !== null;
  return {
    id: row.tenderId,
    tedNumber: row.tedPublicationNumber,
    title: row.titleEn ?? row.titleOriginal,
    titleOriginal: row.titleOriginal,
    language: toLanguage(row.originalLanguage),
    buyer: {
      name: row.buyerName ?? 'Unknown buyer',
      country: row.buyerCountry ?? '',
      city: row.buyerCity ?? '',
    },
    cpv: row.cpvCodes.map((code) => ({ code, label: '' })),
    valueEur: isEuro && row.valueCents !== null ? row.valueCents / CENTS_PER_EUR : null,
    procedure: row.procedureType ?? '',
    lots: Array.isArray(row.lots) ? row.lots.length : 0,
    publishedAt: row.publishedAt.toISOString(),
    deadline: row.deadlineAt?.toISOString() ?? '',
    tedUrl: row.tedUrl,
    aiStatus: summary.success ? 'ready' : 'pending',
    summary: summary.success ? summary.data.whatTheyWant : null,
    scope: summary.success ? summary.data.scope.join('; ') : null,
    duration: summary.success ? summary.data.duration : null,
    awardCriteria: summary.success ? describeCriteria(summary.data.awardCriteria) : null,
  };
}

export function toFeedItem(row: FeedRow, profileId: string): FeedItemDto {
  const judge = storedJudgeSchema.safeParse(row.judge);
  return {
    tender: toTenderDto(row),
    match: {
      id: row.matchId,
      tenderId: row.tenderId,
      profileId,
      score: Math.round(row.finalScore),
      breakdown: toBreakdown(row.features),
      reasons: judge.success
        ? judge.data.reasons.map((reason) => ({
            text: reason.text,
            quote: reason.quote,
            passageId: null,
          }))
        : [],
      aiChecked: judge.success,
      status: row.status as MatchStatus,
    },
  };
}
