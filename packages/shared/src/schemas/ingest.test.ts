import { describe, expect, it } from 'vitest';
import { jobKeySchema } from '../queues';
import {
  backfillRequestSchema,
  fetchWindowJobKey,
  fetchWindowPayloadSchema,
  normalizedNoticeSchema,
  upsertNoticeJobKey,
  retryFailureJobKey,
  backfillJobKey,
  backfillPayloadSchema,
  backfillDays,
  retryFailurePayloadSchema,
  INGEST_SCHEDULED_JOB_KEY,
  upsertNoticePayloadSchema,
  MAX_BACKFILL_DAYS,
} from './ingest';

const HASH = 'a'.repeat(64);

const validNotice = {
  publicationNumber: '828247-2026',
  noticeType: 'can-standard',
  procedureType: 'open',
  originalLanguage: 'de',
  titleOriginal: 'Gamifizierte Loesungen',
  descriptionOriginal: null,
  buyer: { name: 'Berliner Feuerwehr', country: 'DE', city: 'Berlin' },
  country: 'DE',
  cpvCodes: ['72212190'],
  nutsCodes: ['DE300'],
  estimatedValueCents: null,
  currency: null,
  publishedAt: '2026-11-29T23:00:00.000Z',
  deadlineAt: null,
  lots: [],
  tedUrl: 'https://ted.europa.eu/en/notice/-/detail/828247-2026',
  documentUrls: [],
};

describe('job keys', () => {
  it('builds an upsert key that satisfies jobKeySchema', () => {
    const key = upsertNoticeJobKey('828247-2026', HASH);

    expect(key).toBe(`ingest.upsert.828247-2026.${HASH}`);
    expect(jobKeySchema.safeParse(key).success).toBe(true);
  });

  it('builds fetch-window keys that satisfy jobKeySchema', () => {
    const scheduled = fetchWindowJobKey({
      kind: 'scheduled',
      at: new Date('2026-12-03T10:07:00Z'),
    });
    const backfill = fetchWindowJobKey({ kind: 'backfill', day: '2026-11-30' });

    expect(scheduled).toBe('ingest.fetch-window.scheduled.2026120310');
    expect(backfill).toBe('ingest.fetch-window.backfill.20261130');
    expect(jobKeySchema.safeParse(scheduled).success).toBe(true);
    expect(jobKeySchema.safeParse(backfill).success).toBe(true);
  });
});

describe('normalizedNoticeSchema', () => {
  it('accepts a complete notice', () => {
    expect(normalizedNoticeSchema.safeParse(validNotice).success).toBe(true);
  });

  it.each([
    ['publication number', { publicationNumber: 'abc' }],
    ['title', { titleOriginal: '' }],
    ['buyer country', { buyer: { name: 'x', country: 'DEU', city: null } }],
    ['published date', { publishedAt: 'yesterday' }],
    ['ted url', { tedUrl: 'not a url' }],
  ])('rejects an invalid %s', (_label, patch) => {
    expect(normalizedNoticeSchema.safeParse({ ...validNotice, ...patch }).success).toBe(false);
  });
});

describe('payload schemas', () => {
  it('parses a scheduled fetch-window payload without a window', () => {
    const parsed = fetchWindowPayloadSchema.parse({
      jobKey: 'ingest.fetch-window.scheduled.2026120310',
      kind: 'scheduled',
    });

    expect(parsed.windowFrom).toBeUndefined();
  });

  it('requires a window for backfill payloads', () => {
    const result = fetchWindowPayloadSchema.safeParse({
      jobKey: 'ingest.fetch-window.backfill.20261130',
      kind: 'backfill',
    });

    expect(result.success).toBe(false);
  });

  it('parses an upsert payload', () => {
    const result = upsertNoticePayloadSchema.safeParse({
      jobKey: upsertNoticeJobKey('828247-2026', HASH),
      runId: '0198a1d2-7c11-7b57-9a4e-0a5d5b6d7c10',
      contentHash: HASH,
      notice: validNotice,
      raw: { 'publication-number': '828247-2026' },
    });

    expect(result.success).toBe(true);
  });
});

describe('backfillRequestSchema', () => {
  it('accepts a valid range', () => {
    expect(backfillRequestSchema.safeParse({ from: '2026-11-01', to: '2026-11-03' }).success).toBe(
      true,
    );
  });

  it('rejects a reversed range', () => {
    expect(backfillRequestSchema.safeParse({ from: '2026-11-03', to: '2026-11-01' }).success).toBe(
      false,
    );
  });

  it('rejects a range longer than the maximum', () => {
    const result = backfillRequestSchema.safeParse({ from: '2026-01-01', to: '2026-12-31' });

    expect(result.success).toBe(false);
    expect(MAX_BACKFILL_DAYS).toBe(30);
  });
});

describe('retry and scheduler keys', () => {
  const failureId = '0198a1d2-7c11-7b57-9a4e-0a5d5b6d7c10';

  it('builds a retry key that changes with the attempt count', () => {
    const first = retryFailureJobKey(failureId, 5);
    const second = retryFailureJobKey(failureId, 6);

    expect(first).toBe(`ingest.retry.${failureId}.5`);
    expect(first).not.toBe(second);
    expect(jobKeySchema.safeParse(first).success).toBe(true);
  });

  it('parses a retry payload', () => {
    expect(
      retryFailurePayloadSchema.safeParse({ jobKey: retryFailureJobKey(failureId, 1), failureId })
        .success,
    ).toBe(true);
    expect(
      retryFailurePayloadSchema.safeParse({ jobKey: 'ingest.retry.x', failureId: 'nope' }).success,
    ).toBe(false);
  });

  it('uses a valid job key for the scheduler template', () => {
    expect(jobKeySchema.safeParse(INGEST_SCHEDULED_JOB_KEY).success).toBe(true);
  });
});

describe('backfill job', () => {
  it('builds a key from the range that satisfies jobKeySchema', () => {
    const key = backfillJobKey({ from: '2026-11-01', to: '2026-11-03' });

    expect(key).toBe('ingest.backfill.20261101.20261103');
    expect(jobKeySchema.safeParse(key).success).toBe(true);
  });

  it('parses a payload and rejects a reversed range', () => {
    const good = {
      jobKey: 'ingest.backfill.20261101.20261103',
      from: '2026-11-01',
      to: '2026-11-03',
    };

    expect(backfillPayloadSchema.safeParse(good).success).toBe(true);
    expect(backfillPayloadSchema.safeParse({ ...good, from: '2026-11-04' }).success).toBe(false);
  });

  it('lists every day in the range, inclusive', () => {
    expect(backfillDays({ from: '2026-11-29', to: '2026-12-02' })).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(backfillDays({ from: '2026-11-29', to: '2026-11-29' })).toEqual(['2026-11-29']);
  });
});
