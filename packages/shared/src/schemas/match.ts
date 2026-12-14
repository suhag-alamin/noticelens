import { z } from 'zod';
import { jobPayloadSchema } from '../queues';
import { MATCH_WEIGHTS_VERSION } from '../scoring';

export const MATCH_JOB_PROFILE_AGAINST_TENDERS = 'match.profile-against-tenders';
export const MATCH_JOB_JUDGE = 'match.llm-judge';

export const MATCH_JUDGE_TASK = 'match.judge';
export const MATCH_JUDGE_PROMPT_VERSION = 'v1';
export const JUDGE_DAILY_LIMIT = 30;
export const JUDGE_BUDGET_TTL_SECONDS = 2 * 24 * 60 * 60;
export const JUDGE_MAX_OUTPUT_TOKENS = 1_024;
export const JUDGE_NOTICE_MAX_CHARS = 8_000;
export const NOTIFICATION_MATCH_HIGH = 'match_high';

export const FEED_DEFAULT_LIMIT = 20;
export const FEED_MAX_LIMIT = 100;
export const SEMANTIC_RESULT_CAP = 200;

export const MATCH_STATUS_VALUES = ['new', 'seen', 'saved', 'dismissed'] as const;
export const FEED_SORTS = ['score', 'deadline', 'published'] as const;
export const FEED_MODES = ['keyword', 'semantic'] as const;

export const matchJudgeOutputSchema = z.strictObject({
  relevant: z.boolean(),
  confidence: z.number().min(0).max(1),
  reasons: z
    .array(z.strictObject({ text: z.string().min(1), quote: z.string().min(1) }))
    .min(1)
    .max(4),
});
export type MatchJudgeOutput = z.infer<typeof matchJudgeOutputSchema>;

export const storedJudgeSchema = matchJudgeOutputSchema.extend({
  promptVersion: z.string().min(1),
});
export type StoredJudge = z.infer<typeof storedJudgeSchema>;

export const storedFeaturesSchema = z.object({
  semantic: z.number().min(0).max(1),
  cpv: z.number().min(0).max(1),
  country: z.number().min(0).max(1),
  value: z.number().min(0).max(1),
  keywords: z.number().min(0).max(1),
});

export const profileMatchPayloadSchema = jobPayloadSchema.extend({
  workspaceId: z.uuid(),
  profileVersionId: z.uuid(),
});
export type ProfileMatchPayload = z.infer<typeof profileMatchPayloadSchema>;

export const judgePayloadSchema = jobPayloadSchema.extend({
  workspaceId: z.uuid(),
  matchId: z.uuid(),
});
export type JudgePayload = z.infer<typeof judgePayloadSchema>;

export function matchProfileJobKey(profileVersionId: string): string {
  return `match.profile.${profileVersionId}.${MATCH_WEIGHTS_VERSION}`;
}

export function judgeJobKey(matchId: string): string {
  return `judge.${matchId}.${MATCH_JUDGE_PROMPT_VERSION}`;
}

export function judgeBudgetKey(profileId: string, day: string): string {
  return `judge:budget:${profileId}:${day}`;
}

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function toList(value: unknown): unknown {
  if (value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.flatMap((entry) => String(entry).split(','));
  return String(value).split(',');
}

const list = <T extends z.ZodType>(item: T) => z.preprocess(toList, z.array(item).max(40));

export const feedQuerySchema = z.object({
  profileId: z.uuid(),
  minScore: z.coerce.number().min(0).max(100).optional(),
  country: list(z.string().length(2).transform((code) => code.toUpperCase())).default([]),
  cpv: list(z.string().regex(/^[0-9]{2,8}$/)).default([]),
  valueMin: z.coerce.number().min(0).optional(),
  valueMax: z.coerce.number().min(0).optional(),
  deadlineBefore: z.iso.datetime({ offset: true }).optional(),
  status: z.enum(MATCH_STATUS_VALUES).optional(),
  q: z.string().trim().max(200).optional(),
  mode: z.enum(FEED_MODES).default('keyword'),
  sort: z.enum(FEED_SORTS).default('score'),
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(FEED_MAX_LIMIT).default(FEED_DEFAULT_LIMIT),
});
export type FeedQuery = z.infer<typeof feedQuerySchema>;

export const updateMatchStatusSchema = z.object({
  status: z.enum(['seen', 'saved', 'dismissed']),
});
export type UpdateMatchStatusInput = z.infer<typeof updateMatchStatusSchema>;

export const matchFeedbackSchema = z.object({
  vote: z.union([z.literal(1), z.literal(-1)]),
  comment: z.string().trim().max(1_000).optional(),
});
export type MatchFeedbackInput = z.infer<typeof matchFeedbackSchema>;
