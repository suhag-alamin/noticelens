import { z } from 'zod';
import { jobPayloadSchema } from '../queues';
import { profileStepSchema } from './onboarding';

export const PROFILE_EXTRACT_JOB = 'profile.extract';
export const PROFILE_EMBED_JOB = 'profile.embed';
export const MATCH_JOB_PROFILE_BATCH = 'match.profile-batch';

export const PROFILE_EXTRACT_PROMPT_VERSION = 'v1';
export const PROFILE_EXTRACT_TASK = 'profile.extract';
export const PROFILE_TEXT_MAX_CHARS = 40_000;
export const PROFILE_TEXT_MIN_CHARS = 50;
export const PROFILE_CANONICAL_MAX_CHARS = 7_900;
export const PROFILE_MATCH_BATCH_SIZE = 200;
const JOB_KEY_SHA_CHARS = 32;
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const UPLOAD_MAX_PAGES = 50;
export const UPLOAD_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

const tagList = z.array(z.string().trim().min(1)).max(30);

export const profileFieldsSchema = profileStepSchema.extend({
  pastClients: tagList,
});
export type ProfileFields = z.infer<typeof profileFieldsSchema>;

export const profilePreferencesSchema = z
  .object({
    countries: z.array(z.string().length(2)).min(1).max(40),
    languages: z.array(z.string().min(2).max(8)).max(30),
    valueMinEur: z.number().int().min(0),
    valueMaxEur: z.number().int().min(0),
    cpvCodes: z
      .array(z.string().regex(/^[0-9]{8}$/))
      .min(1)
      .max(60),
  })
  .refine((value) => value.valueMaxEur >= value.valueMinEur, {
    path: ['valueMaxEur'],
    message: 'The maximum must be at least the minimum.',
  });
export type ProfilePreferences = z.infer<typeof profilePreferencesSchema>;

export const profileExtractionSchema = z.strictObject({
  summary: z.string(),
  services: tagList,
  sectors: tagList,
  technologies: tagList,
  certifications: tagList,
  pastClients: tagList,
  typicalContractValue: z
    .object({
      min: z.number().min(0).nullable(),
      max: z.number().min(0).nullable(),
      currency: z.string().length(3),
    })
    .nullable(),
  countries: z.array(z.string().length(2)).max(40),
  languages: z.array(z.string().min(2).max(8)).max(30),
  suggestedCpv: z.array(z.string().regex(/^[0-9]{8}$/)).max(60),
});
export type ProfileExtraction = z.infer<typeof profileExtractionSchema>;

export const extractRequestSchema = z
  .object({
    fileId: z.uuid().optional(),
    text: z.string().min(PROFILE_TEXT_MIN_CHARS).max(PROFILE_TEXT_MAX_CHARS).optional(),
  })
  .refine((value) => (value.fileId === undefined) !== (value.text === undefined), {
    message: 'Provide either fileId or text.',
  });
export type ExtractRequest = z.infer<typeof extractRequestSchema>;

const profileName = z.string().trim().min(2).max(80);

export const createProfileSchema = z.object({
  name: profileName,
  fields: profileFieldsSchema,
  preferences: profilePreferencesSchema,
  sourceFileId: z.uuid().optional(),
});
export type CreateProfileInput = z.infer<typeof createProfileSchema>;

export const updateProfileSchema = createProfileSchema.extend({
  expectedVersion: z.number().int().min(1),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const profileExtractPayloadSchema = jobPayloadSchema.extend({
  workspaceId: z.uuid(),
  userId: z.string().min(1),
  fileId: z.uuid().nullable(),
  text: z.string().max(PROFILE_TEXT_MAX_CHARS).nullable(),
});
export type ProfileExtractPayload = z.infer<typeof profileExtractPayloadSchema>;

export const profileEmbedPayloadSchema = jobPayloadSchema.extend({
  workspaceId: z.uuid(),
  userId: z.string().min(1),
  profileVersionId: z.uuid(),
});
export type ProfileEmbedPayload = z.infer<typeof profileEmbedPayloadSchema>;

export const profileMatchBatchPayloadSchema = jobPayloadSchema.extend({
  workspaceId: z.uuid(),
  profileVersionId: z.uuid(),
  batch: z.number().int().min(0),
  tenderVersionIds: z.array(z.uuid()).min(1).max(PROFILE_MATCH_BATCH_SIZE),
});
export type ProfileMatchBatchPayload = z.infer<typeof profileMatchBatchPayloadSchema>;

export const JOB_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export interface JobStatusDto {
  jobId: string;
  status: JobStatus;
  result: ProfileExtraction | null;
  error: { code: string; message: string } | null;
}

export interface JobEventDto {
  type: 'job';
  workspaceId: string;
  job: JobStatusDto;
}

export function profileExtractJobKey(workspaceId: string, sha256: string): string {
  return `profile.extract.${workspaceId}.${sha256.slice(0, JOB_KEY_SHA_CHARS)}.${PROFILE_EXTRACT_PROMPT_VERSION}`;
}

export function profileEmbedJobKey(profileVersionId: string): string {
  return `profile.embed.${profileVersionId}`;
}

export function matchProfileJobKey(profileVersionId: string, batch: number): string {
  return `match.profile.${profileVersionId}.b${batch}`;
}

export function workspaceEventsChannel(workspaceId: string): string {
  return `ws.${workspaceId}.events`;
}

function line(label: string, values: readonly string[]): string {
  return values.length > 0 ? `${label}: ${values.join(', ')}` : '';
}

export function buildProfileCanonicalText(
  fields: ProfileFields,
  preferences: ProfilePreferences,
): string {
  const text = [
    fields.summary,
    line('Services', fields.services),
    line('Sectors', fields.sectors),
    line('Technologies', fields.technologies),
    line('Certifications', fields.certifications),
    line('Past clients', fields.pastClients),
    line('Countries', preferences.countries),
    line('Languages', preferences.languages),
    line('CPV codes', preferences.cpvCodes),
  ]
    .filter((part) => part.length > 0)
    .join('\n');
  return text.slice(0, PROFILE_CANONICAL_MAX_CHARS);
}
