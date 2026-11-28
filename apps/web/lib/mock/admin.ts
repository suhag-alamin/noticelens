import type {
  AdminOverviewDto,
  AdminUserDto,
  AdminWorkspaceDto,
  AiUsageDayDto,
  AiUsageRowDto,
  AuditEntryDto,
  EvalQueueItemDto,
  EvalRunDto,
  IngestFailureDto,
  IngestRunDto,
} from '@tenderlens/shared';
import { addDays, MOCK_NOW } from './util';

const DAYS = ['22 Nov', '23 Nov', '24 Nov', '25 Nov', '26 Nov', '27 Nov', '28 Nov'] as const;
const INGESTED = [1190, 1244, 1102, 1301, 1276, 1284, 612] as const;
const FAILED = [4, 2, 9, 3, 5, 2, 1] as const;

export const ADMIN_OVERVIEW: AdminOverviewDto = {
  users: 128,
  workspaces: 74,
  activeSubscriptions: 19,
  tendersIngested: 18_432,
  queueDepth: 23,
  errorRatePct: 0.4,
  daily: DAYS.map((day, index) => ({ day, ingested: INGESTED[index] ?? 0, failed: FAILED[index] ?? 0 })),
};

export const INGEST_RUNS: readonly IngestRunDto[] = Array.from({ length: 10 }, (_, index) => {
  const started = addDays(MOCK_NOW, -(index + 1) / 24);
  const isRunning = index === 0;
  const isPartial = index === 4;
  return {
    id: `run-${400 - index}`,
    startedAt: started,
    finishedAt: isRunning ? null : addDays(new Date(started), 0.004),
    fetched: 180 + ((index * 37) % 90),
    created: 20 + ((index * 11) % 25),
    updated: 4 + ((index * 5) % 12),
    failed: isPartial ? 6 : index % 5 === 2 ? 1 : 0,
    status: isRunning ? 'running' : isPartial ? 'partial' : 'success',
  };
});

export const INGEST_FAILURES: readonly IngestFailureDto[] = [
  { id: 'f1', publicationNumber: '640259-2026', stage: 'translate', error: 'Provider returned 429 after 5 attempts', attempts: 5, at: addDays(MOCK_NOW, -0.2) },
  { id: 'f2', publicationNumber: '640222-2026', stage: 'fetch', error: 'TED notice XML missing the lots element', attempts: 5, at: addDays(MOCK_NOW, -0.6) },
  { id: 'f3', publicationNumber: '640185-2026', stage: 'embed', error: 'Text too short to embed (12 characters)', attempts: 3, at: addDays(MOCK_NOW, -1.1) },
  { id: 'f4', publicationNumber: '640148-2026', stage: 'requirements', error: 'Model output failed schema validation', attempts: 5, at: addDays(MOCK_NOW, -1.4) },
];

export const AI_USAGE_ROWS: readonly AiUsageRowDto[] = [
  { task: 'translate', provider: 'gemini', calls: 3120, tokens: 4_210_000, p50Ms: 820, p95Ms: 2100, cacheHitPct: 12, failovers: 41, costEur: 0 },
  { task: 'summarize', provider: 'gemini', calls: 1184, tokens: 3_020_000, p50Ms: 1400, p95Ms: 3300, cacheHitPct: 31, failovers: 22, costEur: 0 },
  { task: 'judge match', provider: 'groq', calls: 1450, tokens: 1_980_000, p50Ms: 380, p95Ms: 910, cacheHitPct: 48, failovers: 0, costEur: 0 },
  { task: 'chat', provider: 'groq', calls: 902, tokens: 1_340_000, p50Ms: 520, p95Ms: 1300, cacheHitPct: 6, failovers: 3, costEur: 0 },
  { task: 'extract requirements', provider: 'gemini', calls: 760, tokens: 2_110_000, p50Ms: 1900, p95Ms: 4200, cacheHitPct: 27, failovers: 14, costEur: 0 },
];

export const AI_USAGE_DAILY: readonly AiUsageDayDto[] = DAYS.map((day, index) => ({
  day,
  gemini: 620 + ((index * 83) % 260),
  groq: 280 + ((index * 61) % 190),
}));

export const EVAL_RUNS: readonly EvalRunDto[] = [
  { id: 'e4', commit: '9c1a7f2', promptVersion: 'judge-v4', model: 'gemini-flash', mode: 'replay', datasetVersion: 'v2', at: addDays(MOCK_NOW, -1), isBaseline: true, metrics: { precision: 0.84, recall: 0.79, f1: 0.81, precisionAt10: 0.9, faithfulness: 0.93, requirementAccuracy: 0.88, costEur: 0, p95Ms: 3100 } },
  { id: 'e3', commit: '5be03d9', promptVersion: 'judge-v3', model: 'gemini-flash', mode: 'replay', datasetVersion: 'v2', at: addDays(MOCK_NOW, -6), isBaseline: false, metrics: { precision: 0.81, recall: 0.77, f1: 0.79, precisionAt10: 0.87, faithfulness: 0.9, requirementAccuracy: 0.85, costEur: 0, p95Ms: 3300 } },
  { id: 'e2', commit: 'a74d210', promptVersion: 'judge-v3', model: 'groq-llama', mode: 'live', datasetVersion: 'v1', at: addDays(MOCK_NOW, -12), isBaseline: false, metrics: { precision: 0.76, recall: 0.74, f1: 0.75, precisionAt10: 0.82, faithfulness: 0.86, requirementAccuracy: 0.8, costEur: 0, p95Ms: 1200 } },
  { id: 'e1', commit: '1f08b3c', promptVersion: 'judge-v1', model: 'gemini-flash', mode: 'replay', datasetVersion: 'v1', at: addDays(MOCK_NOW, -20), isBaseline: false, metrics: { precision: 0.68, recall: 0.71, f1: 0.69, precisionAt10: 0.76, faithfulness: 0.8, requirementAccuracy: 0.74, costEur: 0, p95Ms: 3600 } },
];

export const EVAL_QUEUE: readonly EvalQueueItemDto[] = [
  {
    id: 'q1',
    profileKey: 'web-agency',
    profileName: 'Web agency (fictional)',
    profileSummary: '18 person agency. Builds accessible websites and web apps for public sector clients in DE, AT, NL. React, Drupal. ISO 27001. Typical contract EUR 50k to 300k.',
    tenderTitle: 'Redesign and accessibility audit of the city web portal',
    tenderBuyer: 'Stadt Leipzig, Germany',
    tenderText: 'The city wants an agency to audit its main web portal against WCAG 2.2 AA, redesign it to be responsive, and migrate it to an open source CMS. Work runs for 14 months. Bidders must show two references for public sector websites from the last three years. Estimated value EUR 180,000.',
  },
  {
    id: 'q2',
    profileKey: 'data-consultancy',
    profileName: 'Data consultancy (fictional)',
    profileSummary: '12 person consultancy. Data platforms, dbt, dashboards for transport and utilities. Typical contract EUR 100k to 500k. Germany and Netherlands.',
    tenderTitle: 'Data platform for water management',
    tenderBuyer: 'Waterschap Rijn en IJssel, Netherlands',
    tenderText: 'Central platform for water level sensors, forecasts and open dashboards. Experience with time series databases is required. Hosting must be in the EU. 30 month contract, estimated value EUR 310,000.',
  },
  {
    id: 'q3',
    profileKey: 'infra-engineering',
    profileName: 'Infrastructure engineering (fictional)',
    profileSummary: '40 person engineering firm. Structural surveys, bridge inspection, digital twins. Typical contract EUR 200k to 1M. Nordics and Germany.',
    tenderTitle: 'Website maintenance services',
    tenderBuyer: 'Narodowy Fundusz Zdrowia, Poland',
    tenderText: 'Maintenance of 12 public websites: security patches, content support and a monthly report. Fixed monthly fee. 24 month contract, estimated value EUR 52,000.',
  },
];

export const ADMIN_USERS: readonly AdminUserDto[] = [
  { id: 'au1', name: 'Ana Krause', email: 'ana@nordlicht.example', workspaces: 1, createdAt: addDays(MOCK_NOW, -90), status: 'active', has2fa: true },
  { id: 'au2', name: 'Jonas Weber', email: 'jonas@nordlicht.example', workspaces: 1, createdAt: addDays(MOCK_NOW, -88), status: 'active', has2fa: false },
  { id: 'au3', name: 'Mira Kovač', email: 'mira@kovac.example', workspaces: 2, createdAt: addDays(MOCK_NOW, -61), status: 'active', has2fa: true },
  { id: 'au4', name: 'Tom Visser', email: 'tom@visser.example', workspaces: 1, createdAt: addDays(MOCK_NOW, -44), status: 'disabled', has2fa: false },
  { id: 'au5', name: 'Clara Bianchi', email: 'clara@bianchi.example', workspaces: 1, createdAt: addDays(MOCK_NOW, -30), status: 'active', has2fa: true },
  { id: 'au6', name: 'Piotr Nowak', email: 'piotr@nowak.example', workspaces: 1, createdAt: addDays(MOCK_NOW, -22), status: 'active', has2fa: false },
  { id: 'au7', name: 'Elena García', email: 'elena@garcia.example', workspaces: 3, createdAt: addDays(MOCK_NOW, -15), status: 'active', has2fa: true },
  { id: 'au8', name: 'Lea Hartmann', email: 'lea@nordlicht.example', workspaces: 1, createdAt: addDays(MOCK_NOW, -3), status: 'active', has2fa: false },
];

export const ADMIN_WORKSPACES: readonly AdminWorkspaceDto[] = [
  { id: 'aw1', name: 'Nordlicht Digital', plan: 'pro', members: 3, profiles: 2, aiCalls30d: 1840, createdAt: addDays(MOCK_NOW, -90) },
  { id: 'aw2', name: 'Kovač Data Studio', plan: 'free', members: 1, profiles: 1, aiCalls30d: 210, createdAt: addDays(MOCK_NOW, -61) },
  { id: 'aw3', name: 'Visser Bouw Advies', plan: 'team', members: 8, profiles: 6, aiCalls30d: 5120, createdAt: addDays(MOCK_NOW, -44) },
  { id: 'aw4', name: 'Bianchi Engineering', plan: 'pro', members: 3, profiles: 3, aiCalls30d: 960, createdAt: addDays(MOCK_NOW, -30) },
  { id: 'aw5', name: 'Nowak Software', plan: 'free', members: 1, profiles: 1, aiCalls30d: 88, createdAt: addDays(MOCK_NOW, -22) },
];

export const AUDIT_LOG: readonly AuditEntryDto[] = [
  { id: 'l1', at: addDays(MOCK_NOW, -0.02), actor: 'ana@nordlicht.example', action: 'pipeline.stage_changed', target: 'pi-t02', ip: '203.0.113.14' },
  { id: 'l2', at: addDays(MOCK_NOW, -0.1), actor: 'jonas@nordlicht.example', action: 'member.invited', target: 'lea@nordlicht.example', ip: '203.0.113.22' },
  { id: 'l3', at: addDays(MOCK_NOW, -0.3), actor: 'admin@tenderlens.example', action: 'ingest.failure_retried', target: 'f2', ip: '198.51.100.7' },
  { id: 'l4', at: addDays(MOCK_NOW, -0.5), actor: 'mira@kovac.example', action: 'profile.updated', target: 'p2', ip: '203.0.113.31' },
  { id: 'l5', at: addDays(MOCK_NOW, -1), actor: 'admin@tenderlens.example', action: 'user.disabled', target: 'tom@visser.example', ip: '198.51.100.7' },
  { id: 'l6', at: addDays(MOCK_NOW, -1.2), actor: 'ana@nordlicht.example', action: 'billing.checkout_started', target: 'pro', ip: '203.0.113.14' },
  { id: 'l7', at: addDays(MOCK_NOW, -2), actor: 'clara@bianchi.example', action: 'auth.login', target: 'clara@bianchi.example', ip: '192.0.2.88' },
  { id: 'l8', at: addDays(MOCK_NOW, -2.4), actor: 'admin@tenderlens.example', action: 'eval.run_started', target: 'e4', ip: '198.51.100.7' },
  { id: 'l9', at: addDays(MOCK_NOW, -3), actor: 'piotr@nowak.example', action: 'auth.password_reset', target: 'piotr@nowak.example', ip: '192.0.2.120' },
  { id: 'l10', at: addDays(MOCK_NOW, -3.3), actor: 'elena@garcia.example', action: 'workspace.created', target: 'Garcia Consulting', ip: '192.0.2.201' },
];
