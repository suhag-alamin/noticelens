import type { PipelineState } from '../enums';

export interface AdminOverviewDto {
  users: number;
  workspaces: number;
  activeSubscriptions: number;
  tendersIngested: number;
  queueDepth: number;
  errorRatePct: number;
  daily: { day: string; ingested: number; failed: number }[];
}

export type IngestRunStatus = 'pending' | 'running' | 'succeeded' | 'partial' | 'failed';

export interface IngestRunDto {
  id: string;
  kind: 'scheduled' | 'backfill';
  status: IngestRunStatus;
  windowFrom: string;
  windowTo: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  fetched: number;
  createdNew: number;
  versioned: number;
  unchanged: number;
  failed: number;
  error: string | null;
}

export interface IngestFailureDto {
  id: string;
  runId: string | null;
  publicationNumber: string | null;
  stage: 'fetch' | 'normalize' | 'upsert' | 'translate' | 'embed' | 'summarize' | 'match';
  error: string;
  attempts: number;
  deadLettered: boolean;
  resolvedAt: string | null;
  at: string;
}

export interface IngestHealthDto {
  enabled: boolean;
  scope: { cpvPrefixes: string[]; countries: string[] };
  lastSuccessAt: string | null;
  lastRun: { status: IngestRunStatus; finishedAt: string | null } | null;
  openFailures: number;
  deadLettered: number;
  nextRunAt: string;
}

export type PipelineCountsDto = Record<PipelineState, number> & { withSummary: number };

export interface BackfillAcceptedDto {
  jobKey: string;
  days: number;
}

export interface AiUsageRowDto {
  task: string;
  provider: 'gemini' | 'groq';
  calls: number;
  tokens: number;
  p50Ms: number;
  p95Ms: number;
  cacheHitPct: number;
  failovers: number;
  costEur: number;
}

export interface AiUsageDayDto {
  day: string;
  gemini: number;
  groq: number;
}

export type EvalLabel = 'relevant' | 'not-relevant' | 'unsure';

export interface EvalMetricsDto {
  precision: number;
  recall: number;
  f1: number;
  precisionAt10: number;
  faithfulness: number;
  requirementAccuracy: number;
  costEur: number;
  p95Ms: number;
}

export interface EvalRunDto {
  id: string;
  commit: string;
  promptVersion: string;
  model: string;
  mode: 'replay' | 'live';
  datasetVersion: string;
  at: string;
  isBaseline: boolean;
  metrics: EvalMetricsDto;
}

export interface EvalQueueItemDto {
  id: string;
  profileKey: string;
  profileName: string;
  profileSummary: string;
  tenderTitle: string;
  tenderBuyer: string;
  tenderText: string;
}

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  workspaces: number;
  createdAt: string;
  status: 'active' | 'disabled';
  has2fa: boolean;
}

export interface AdminWorkspaceDto {
  id: string;
  name: string;
  plan: 'free' | 'pro' | 'team';
  members: number;
  profiles: number;
  aiCalls30d: number;
  createdAt: string;
}

export interface AuditEntryDto {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  ip: string;
}
