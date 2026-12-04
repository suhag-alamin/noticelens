import { z } from 'zod';
import { jobPayloadSchema } from '../queues';

export const ENRICH_JOB_DETECT_TRANSLATE = 'enrich.detect-translate';
export const ENRICH_JOB_CHUNK_EMBED = 'enrich.chunk-embed';
export const ENRICH_JOB_SUMMARIZE_EXTRACT = 'enrich.summarize-extract';
export const MATCH_JOB_TENDER_AGAINST_PROFILES = 'match.tender-against-profiles';

export const SUMMARY_PROMPT_VERSION = 'v1';
export const LAZY_SUMMARY_MIN_FEATURE_SCORE = 40;

export const enrichPayloadSchema = jobPayloadSchema.extend({ tenderVersionId: z.uuid() });
export type EnrichPayload = z.infer<typeof enrichPayloadSchema>;

export function detectTranslateJobKey(tenderVersionId: string): string {
  return `enrich.${tenderVersionId}.translate`;
}

export function chunkEmbedJobKey(tenderVersionId: string): string {
  return `enrich.${tenderVersionId}.chunk-embed`;
}

export function summarizeJobKey(tenderVersionId: string): string {
  return `enrich.${tenderVersionId}.summary.${SUMMARY_PROMPT_VERSION}`;
}

export function matchTenderJobKey(tenderVersionId: string): string {
  return `match.${tenderVersionId}.tender-against-profiles`;
}

export const tenderTranslateOutputSchema = z.object({
  titleEn: z.string().min(1),
  descriptionEn: z.string().nullable(),
});
export type TenderTranslateOutput = z.infer<typeof tenderTranslateOutputSchema>;

export const tenderSummaryOutputSchema = z.strictObject({
  whatTheyWant: z.string().min(1),
  scope: z.array(z.string().min(1)),
  duration: z.string().nullable(),
  keyDates: z.array(z.object({ label: z.string().min(1), date: z.string().min(1) })),
  awardCriteria: z.array(
    z.object({ name: z.string().min(1), weight: z.number().min(0).max(100).nullable() }),
  ),
  eligibility: z.array(z.string().min(1)),
});
export type TenderSummaryOutput = z.infer<typeof tenderSummaryOutputSchema>;

export const REQUIREMENT_CATEGORIES = [
  'eligibility',
  'certification',
  'financial',
  'technical',
  'legal',
  'other',
] as const;

export const tenderRequirementSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  category: z.enum(REQUIREMENT_CATEGORIES).catch('other'),
  mandatory: z.boolean(),
  quote: z.string().min(1),
});
export type TenderRequirement = z.infer<typeof tenderRequirementSchema>;

export const tenderRequirementsOutputSchema = z.object({
  requirements: z.array(tenderRequirementSchema),
});
export type TenderRequirementsOutput = z.infer<typeof tenderRequirementsOutputSchema>;
