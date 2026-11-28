import type { UserSummary } from './common';

export const PIPELINE_STAGES = [
  'watching',
  'qualifying',
  'preparing',
  'submitted',
  'won',
  'lost',
  'no-bid',
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];
export type Decision = 'bid' | 'no-bid' | 'undecided';

export interface PipelineItemDto {
  id: string;
  tenderId: string;
  profileId: string;
  stage: PipelineStage;
  position: number;
  assigneeId: string | null;
  version: number;
  decision: Decision;
  decisionReason: string;
  noteCount: number;
}

export interface ActivityEventDto {
  id: string;
  actor: UserSummary;
  kind: 'stage' | 'comment' | 'assign' | 'decision' | 'saved';
  text: string;
  at: string;
}

export interface CommentDto {
  id: string;
  author: UserSummary;
  body: string;
  at: string;
}
