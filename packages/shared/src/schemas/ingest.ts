import { z } from 'zod';
import { jobPayloadSchema } from '../queues';
import { uuidPageQuerySchema } from './workspace';

export const INGEST_SOURCE_TED = 'ted';
export const INGEST_JOB_FETCH_WINDOW = 'ingest.fetch-window';
export const INGEST_JOB_UPSERT_NOTICE = 'ingest.upsert-notice';
export const INGEST_JOB_BACKFILL = 'ingest.backfill';
export const INGEST_JOB_RETRY_FAILURE = 'ingest.retry-failure';
export const INGEST_SCHEDULED_JOB_KEY = 'ingest.fetch-window.scheduled';
export const INGEST_LOCK_KEY = 'ingest:ted';
export const INGEST_WATERMARK_OVERLAP_DAYS = 2;
export const MAX_FAILURE_ATTEMPTS = 5;
export const MAX_BACKFILL_DAYS = 30;

export const INGEST_FAILURE_STAGES = [
  'fetch',
  'normalize',
  'upsert',
  'translate',
  'embed',
  'summarize',
  'match',
] as const;
export const ingestFailureStageSchema = z.enum(INGEST_FAILURE_STAGES);
export type IngestFailureStage = z.infer<typeof ingestFailureStageSchema>;

export const INGEST_RUN_KINDS = ['scheduled', 'backfill'] as const;
export const ingestRunKindSchema = z.enum(INGEST_RUN_KINDS);
export type IngestRunKind = z.infer<typeof ingestRunKindSchema>;

export const ingestScopeSchema = z.object({
  cpvPrefixes: z.array(z.string().regex(/^\d{2,8}$/)).default([]),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).default([]),
});
export type IngestScope = z.infer<typeof ingestScopeSchema>;

const country2 = z.string().regex(/^[A-Z]{2}$/);
const currency3 = z.string().regex(/^[A-Z]{3}$/);
const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');
const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/);

export const normalizedLotSchema = z.object({
  id: z.string().min(1),
  title: z.string().nullable(),
  description: z.string().nullable(),
  valueCents: z.number().int().nonnegative().nullable(),
  currency: currency3.nullable(),
});
export type NormalizedLot = z.infer<typeof normalizedLotSchema>;

export const normalizedNoticeSchema = z.object({
  publicationNumber: z.string().regex(/^\d+-\d{4}$/),
  noticeType: z.string().min(1).nullable(),
  procedureType: z.string().min(1).nullable(),
  originalLanguage: z
    .string()
    .regex(/^[a-z]{2}$/)
    .nullable(),
  titleOriginal: z.string().min(1),
  descriptionOriginal: z.string().min(1).nullable(),
  buyer: z.object({
    name: z.string().min(1),
    country: country2,
    city: z.string().min(1).nullable(),
  }),
  country: country2.nullable(),
  cpvCodes: z.array(z.string().regex(/^\d{8}$/)),
  nutsCodes: z.array(z.string().min(2)),
  estimatedValueCents: z.number().int().nonnegative().nullable(),
  currency: currency3.nullable(),
  publishedAt: z.iso.datetime(),
  deadlineAt: z.iso.datetime().nullable(),
  lots: z.array(normalizedLotSchema),
  tedUrl: z.url(),
  documentUrls: z.array(z.url()),
});
export type NormalizedNotice = z.infer<typeof normalizedNoticeSchema>;

export const fetchWindowPayloadSchema = jobPayloadSchema
  .extend({
    kind: ingestRunKindSchema,
    windowFrom: z.iso.datetime().optional(),
    windowTo: z.iso.datetime().optional(),
  })
  .refine((value) => value.kind === 'scheduled' || (value.windowFrom && value.windowTo), {
    message: 'Backfill jobs need windowFrom and windowTo.',
  });
export type FetchWindowPayload = z.infer<typeof fetchWindowPayloadSchema>;

export const upsertNoticePayloadSchema = jobPayloadSchema.extend({
  runId: z.uuid(),
  contentHash: sha256Hex,
  fetchedAt: z.iso.datetime().optional(),
  notice: normalizedNoticeSchema,
  raw: z.record(z.string(), z.unknown()),
});
export type UpsertNoticePayload = z.infer<typeof upsertNoticePayloadSchema>;

export const retryFailurePayloadSchema = jobPayloadSchema.extend({ failureId: z.uuid() });
export type RetryFailurePayload = z.infer<typeof retryFailurePayloadSchema>;

export function retryFailureJobKey(failureId: string, attempts: number): string {
  return `ingest.retry.${failureId}.${attempts}`;
}

export function upsertNoticeJobKey(publicationNumber: string, contentHash: string): string {
  return `ingest.upsert.${publicationNumber}.${contentHash}`;
}

export type FetchWindowKeyInput =
  { kind: 'scheduled'; at: Date } | { kind: 'backfill'; day: string };

export function fetchWindowJobKey(input: FetchWindowKeyInput): string {
  if (input.kind === 'backfill')
    return `ingest.fetch-window.backfill.${input.day.replaceAll('-', '')}`;
  const stamp = input.at.toISOString().slice(0, 13).replace(/\D/g, '');
  return `ingest.fetch-window.scheduled.${stamp}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const backfillRequestSchema = z
  .object({ from: dayString, to: dayString })
  .refine((value) => value.from <= value.to, {
    message: 'from must not be after to.',
    path: ['to'],
  })
  .refine((value) => (Date.parse(value.to) - Date.parse(value.from)) / DAY_MS < MAX_BACKFILL_DAYS, {
    message: `A backfill covers at most ${MAX_BACKFILL_DAYS} days.`,
    path: ['to'],
  });
export type BackfillRequest = z.infer<typeof backfillRequestSchema>;

export const backfillPayloadSchema = jobPayloadSchema
  .extend({ from: dayString, to: dayString })
  .refine((value) => value.from <= value.to, {
    message: 'from must not be after to.',
    path: ['to'],
  });
export type BackfillPayload = z.infer<typeof backfillPayloadSchema>;

export function backfillJobKey(range: BackfillRequest): string {
  return `ingest.backfill.${range.from.replaceAll('-', '')}.${range.to.replaceAll('-', '')}`;
}

export function backfillDays(range: BackfillRequest): string[] {
  const days: string[] = [];
  for (let time = Date.parse(range.from); time <= Date.parse(range.to); time += DAY_MS) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

export const ingestRunsQuerySchema = uuidPageQuerySchema;
export const ingestFailuresQuerySchema = uuidPageQuerySchema.extend({
  state: z.enum(['open', 'dead_lettered', 'resolved']).default('open'),
});
