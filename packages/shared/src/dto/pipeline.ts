import type { BidChoice, DbPipelineStage } from '../enums';
import type { NotificationKind } from '../schemas/pipeline';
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

export interface BoardItemDto {
  id: string;
  tenderId: string;
  profileId: string | null;
  stage: DbPipelineStage;
  position: number;
  version: number;
  assignee: UserSummary | null;
  title: string;
  buyerName: string;
  deadline: string;
  score: number | null;
  decision: BidChoice | null;
  commentCount: number;
}

export interface PipelineActivityDto {
  id: string;
  kind: 'created' | 'stage_changed' | 'moved' | 'assigned' | 'comment';
  actor: UserSummary;
  at: string;
  from: DbPipelineStage | null;
  to: DbPipelineStage | null;
  assignee: UserSummary | null;
  body: string | null;
  mentions: string[];
}

export interface NotificationItemDto {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string;
  at: string;
  isRead: boolean;
}

export interface NotificationListDto {
  items: NotificationItemDto[];
  nextCursor: string | null;
  unreadCount: number;
}

export interface PipelineConflictDetails {
  currentVersion: number;
  updatedBy: string | null;
}
