import { z } from 'zod';
import { BID_CHOICES, pipelineStageSchema } from '../enums';
import { jobPayloadSchema } from '../queues';
import type { NotificationEventDto, PipelineChangeEventDto } from './pipeline';
import type { JobEventDto } from './profile';

export const TENDER_JOB_CHECKLIST = 'tender.checklist';
export const TENDER_JOB_BID_ASSIST = 'tender.bid-assist';

export const CHECKLIST_TASK = 'tender.checklist';
export const CHECKLIST_PROMPT_VERSION = 'v1';
export const CHECKLIST_MAX_OUTPUT_TOKENS = 3_000;
export const BID_ASSIST_TASK = 'bid.assist';
export const BID_ASSIST_PROMPT_VERSION = 'v1';
export const BID_ASSIST_MAX_OUTPUT_TOKENS = 2_000;

export const TENDER_AI_KINDS = ['checklist', 'bid_assist'] as const;
export type TenderAiKind = (typeof TENDER_AI_KINDS)[number];

export const SIMILAR_TENDER_COUNT = 5;
export const TENDER_WAITERS_TTL_SECONDS = 60 * 60;
export const DECISION_REASON_MAX_CHARS = 2_000;

export const CHECKLIST_STATUSES = ['met', 'unclear', 'not_met'] as const;
export const BID_EFFORTS = ['low', 'medium', 'high'] as const;

export const checklistOutputSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      requirementId: z.string().min(1),
      status: z.enum(CHECKLIST_STATUSES),
      explanation: z.string().min(1),
    }),
  ),
});
export type ChecklistOutput = z.infer<typeof checklistOutputSchema>;

export const storedChecklistSchema = checklistOutputSchema.extend({
  promptVersion: z.string().min(1),
});
export type StoredChecklist = z.infer<typeof storedChecklistSchema>;

const bidAssistPointSchema = z.strictObject({
  text: z.string().min(1),
  quote: z.string().min(1).nullable(),
});
export type BidAssistPoint = z.infer<typeof bidAssistPointSchema>;

export const bidAssistOutputSchema = z.strictObject({
  choice: z.enum(BID_CHOICES),
  strengths: z.array(bidAssistPointSchema).max(6),
  gaps: z.array(bidAssistPointSchema).max(6),
  risks: z.array(bidAssistPointSchema).max(6),
  effort: z.enum(BID_EFFORTS),
  rationale: z.string().min(1),
});
export type BidAssistOutput = z.infer<typeof bidAssistOutputSchema>;

export const storedBidAssistSchema = bidAssistOutputSchema.extend({
  promptVersion: z.string().min(1),
});
export type StoredBidAssist = z.infer<typeof storedBidAssistSchema>;

export const tenderAiPayloadSchema = jobPayloadSchema.extend({
  workspaceId: z.uuid(),
  userId: z.string().min(1),
  profileVersionId: z.uuid(),
  tenderVersionId: z.uuid(),
});
export type TenderAiPayload = z.infer<typeof tenderAiPayloadSchema>;

export function checklistJobKey(profileVersionId: string, tenderVersionId: string): string {
  return `tender.checklist.${profileVersionId}.${tenderVersionId}.${CHECKLIST_PROMPT_VERSION}`;
}

export function bidAssistJobKey(profileVersionId: string, tenderVersionId: string): string {
  return `bid.assist.${profileVersionId}.${tenderVersionId}.${BID_ASSIST_PROMPT_VERSION}`;
}

export function tenderWaitersKey(prefix: string, tenderVersionId: string): string {
  return `${prefix}:tender-waiters:${tenderVersionId}`;
}

export const TENDER_EVENT_KINDS = ['summary', 'checklist', 'bid_assist'] as const;

export const tenderEventSchema = z.object({
  type: z.literal('tender'),
  workspaceId: z.uuid(),
  tenderId: z.uuid(),
  kind: z.enum(TENDER_EVENT_KINDS),
});
export type TenderEventDto = z.infer<typeof tenderEventSchema>;
export type WorkspaceEventDto =
  | JobEventDto
  | TenderEventDto
  | PipelineChangeEventDto
  | NotificationEventDto;

export const BID_ASSIST_NOTICE_MAX_CHARS = 8_000;

export const detailQuerySchema = z.object({ profileId: z.uuid().optional() });

export const bidAssistRequestSchema = z.object({ profileId: z.uuid() });

export const decisionBodySchema = z.object({
  decision: z.enum(BID_CHOICES),
  reason: z.string().trim().max(DECISION_REASON_MAX_CHARS),
});

export const pipelineCreateSchema = z.object({
  tenderId: z.uuid(),
  profileId: z.uuid().optional(),
  stage: pipelineStageSchema.optional(),
});

export type DetailQuery = z.infer<typeof detailQuerySchema>;
export type BidAssistRequest = z.infer<typeof bidAssistRequestSchema>;
export type DecisionBody = z.infer<typeof decisionBodySchema>;
export type PipelineCreateInput = z.infer<typeof pipelineCreateSchema>;
