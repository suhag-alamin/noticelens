import { describe, expect, it } from 'vitest';
import { toFeedItem } from './feed-mapper';
import type { FeedRow } from './feed-sql';

const PROFILE = crypto.randomUUID();

function row(patch: Partial<FeedRow> = {}): FeedRow {
  return {
    matchId: crypto.randomUUID(),
    status: 'new',
    finalScore: 78.4,
    featureScore: 70,
    features: { semantic: 0.5, cpv: 1, country: 1, value: 0.5, keywords: 0.25 },
    judge: null,
    sortKey: '78.40',
    tenderId: crypto.randomUUID(),
    tedPublicationNumber: '2026-1',
    titleOriginal: 'Webseite',
    titleEn: 'Website',
    originalLanguage: 'DE',
    cpvCodes: ['72212000'],
    valueCents: 12_345_600,
    currency: 'EUR',
    procedureType: 'open',
    lots: [{}, {}],
    publishedAt: new Date('2026-12-01T00:00:00Z'),
    deadlineAt: new Date('2026-12-30T00:00:00Z'),
    tedUrl: 'https://ted.europa.eu/x',
    summary: null,
    buyerName: 'City',
    buyerCountry: 'DE',
    buyerCity: 'Berlin',
    ...patch,
  };
}

describe('toFeedItem', () => {
  it('maps a feature only match', () => {
    const item = toFeedItem(row(), PROFILE);

    expect(item.tender).toMatchObject({
      title: 'Website',
      titleOriginal: 'Webseite',
      language: 'de',
      valueEur: 123_456,
      lots: 2,
      aiStatus: 'pending',
      summary: null,
    });
    expect(item.match).toMatchObject({
      score: 78,
      aiChecked: false,
      reasons: [],
      profileId: PROFILE,
      breakdown: { semantic: 50, cpv: 100, country: 100, value: 50, keywords: 25 },
    });
  });

  it('maps a judged match and a ready summary', () => {
    const item = toFeedItem(
      row({
        judge: {
          relevant: true,
          confidence: 0.9,
          reasons: [{ text: 'Fits', quote: 'web portal' }],
          promptVersion: 'v1',
        },
        summary: {
          whatTheyWant: 'A new portal',
          scope: ['Design', 'Build'],
          duration: '12 months',
          keyDates: [],
          awardCriteria: [{ name: 'Price', weight: 60 }, { name: 'Quality', weight: null }],
          eligibility: [],
        },
      }),
      PROFILE,
    );

    expect(item.match.aiChecked).toBe(true);
    expect(item.match.reasons).toEqual([{ text: 'Fits', quote: 'web portal', passageId: null }]);
    expect(item.tender).toMatchObject({
      aiStatus: 'ready',
      summary: 'A new portal',
      scope: 'Design; Build',
      awardCriteria: 'Price 60%, Quality',
    });
  });

  it('treats non euro values, unknown languages and missing data safely', () => {
    const item = toFeedItem(
      row({ currency: 'PLN', originalLanguage: 'xx', buyerName: null, deadlineAt: null, features: 'bad' }),
      PROFILE,
    );

    expect(item.tender).toMatchObject({ valueEur: null, language: 'en', deadline: '' });
    expect(item.tender.buyer.name).toBe('Unknown buyer');
    expect(item.match.breakdown.semantic).toBe(0);
  });
});
