import { z } from 'zod';

export const MEMBER_ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export const SUB_STATUSES = ['trialing', 'active', 'past_due', 'canceled'] as const;
export const RUN_STATUSES = ['pending', 'running', 'succeeded', 'partial', 'failed'] as const;
export const PIPELINE_STATES = [
  'fetched',
  'translated',
  'embedded',
  'summarized',
  'matched',
  'failed',
] as const;
export const MATCH_STATUSES = ['new', 'seen', 'saved', 'dismissed'] as const;
export const DB_PIPELINE_STAGES = [
  'watching',
  'qualifying',
  'preparing',
  'submitted',
  'won',
  'lost',
  'no_bid',
] as const;
export const BID_CHOICES = ['bid', 'maybe', 'no_bid'] as const;

export const memberRoleSchema = z.enum(MEMBER_ROLES);
export const subStatusSchema = z.enum(SUB_STATUSES);
export const runStatusSchema = z.enum(RUN_STATUSES);
export const pipelineStateSchema = z.enum(PIPELINE_STATES);
export const matchStatusSchema = z.enum(MATCH_STATUSES);
export const pipelineStageSchema = z.enum(DB_PIPELINE_STAGES);
export const bidChoiceSchema = z.enum(BID_CHOICES);

export type MemberRole = z.infer<typeof memberRoleSchema>;
export type SubStatus = z.infer<typeof subStatusSchema>;
export type RunStatus = z.infer<typeof runStatusSchema>;
export type PipelineState = z.infer<typeof pipelineStateSchema>;
export type MatchStatusDb = z.infer<typeof matchStatusSchema>;
export type DbPipelineStage = z.infer<typeof pipelineStageSchema>;
export type BidChoice = z.infer<typeof bidChoiceSchema>;
