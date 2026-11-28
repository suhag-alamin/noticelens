export interface AdminOverviewDto {
  users: number;
  workspaces: number;
  activeSubscriptions: number;
  tendersIngested: number;
  queueDepth: number;
  errorRatePct: number;
  daily: { day: string; ingested: number; failed: number }[];
}

export interface IngestRunDto {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  fetched: number;
  created: number;
  updated: number;
  failed: number;
  status: 'success' | 'partial' | 'running' | 'failed';
}

export interface IngestFailureDto {
  id: string;
  publicationNumber: string;
  stage: 'fetch' | 'translate' | 'embed' | 'summarize' | 'requirements';
  error: string;
  attempts: number;
  at: string;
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
