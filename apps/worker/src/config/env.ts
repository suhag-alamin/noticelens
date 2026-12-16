import { buildLlmConfig, llmEnvShape, missingLlmVars } from '@noticelens/llm';
import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const DEFAULT_DRAIN_TIMEOUT_MS = 60_000;

export const TED_API_HOSTS = ['api.ted.europa.eu'] as const;
const DEFAULT_TED_API_URL = 'https://api.ted.europa.eu/v3/notices/search';
const MAX_TED_RATE_PER_SEC = 10;
const MAX_INITIAL_LOOKBACK_DAYS = 30;

function isTedApiUrl(value: string): boolean {
  const url = new URL(value);
  return url.protocol === 'https:' && (TED_API_HOSTS as readonly string[]).includes(url.hostname);
}

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    REDIS_URL: z.url(),
    QUEUE_PREFIX: z.string().min(1).default('noticelens'),
    METRICS_HOST: z.string().min(1).default('127.0.0.1'),
    METRICS_PORT: z.coerce.number().int().min(0).max(65535).default(9465),
    WORKER_DRAIN_TIMEOUT_MS: z.coerce.number().int().positive().default(DEFAULT_DRAIN_TIMEOUT_MS),
    ENABLE_SAMPLE_JOB: booleanFlag.default(false),
    MAIL_TRANSPORT: z.enum(['smtp', 'resend']).default('smtp'),
    SMTP_HOST: z.string().min(1).default('127.0.0.1'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    RESEND_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.string().min(3).default('NoticeLens <no-reply@noticelens.localhost>'),
    DATABASE_URL_WORKER: z.url().optional(),
    STRIPE_SECRET_KEY: z.string().min(1).optional(),
    EMBEDDINGS_WARM: booleanFlag.default(false),
    HF_LOCAL_ONLY: booleanFlag.default(false),
    EMBEDDING_REVISION: z.string().regex(/^[a-f0-9]{40}$/, 'must be a 40 character commit hash').optional(),
    INGEST_ENABLED: booleanFlag.default(false),
    ENRICH_ENABLED: booleanFlag.default(false),
    PROFILES_ENABLED: booleanFlag.default(false),
    MATCH_ENABLED: booleanFlag.default(false),
    DETAIL_ENABLED: booleanFlag.default(false),
    S3_ENDPOINT: z.url().optional(),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY: z.string().min(1).optional(),
    S3_SECRET_KEY: z.string().min(1).optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    TED_API_URL: z.url().refine(isTedApiUrl, 'must be an https URL on api.ted.europa.eu').default(DEFAULT_TED_API_URL),
    TED_RATE_PER_SEC: z.coerce.number().positive().max(MAX_TED_RATE_PER_SEC).default(1),
    INGEST_INITIAL_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(MAX_INITIAL_LOOKBACK_DAYS).default(3),
    ...llmEnvShape,
  })
  .refine((env) => env.MAIL_TRANSPORT !== 'resend' || env.RESEND_API_KEY !== undefined, {
    path: ['RESEND_API_KEY'],
    message: 'RESEND_API_KEY is required when MAIL_TRANSPORT is resend',
  })
  .superRefine((env, ctx) => {
    if (env.EMBEDDINGS_WARM && env.NODE_ENV === 'production' && !env.HF_LOCAL_ONLY) {
      ctx.addIssue({
        code: 'custom',
        path: ['HF_LOCAL_ONLY'],
        message: 'HF_LOCAL_ONLY must be true in production so the model is never downloaded at runtime',
      });
    }
    if (env.INGEST_ENABLED && !env.DATABASE_URL_WORKER) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_WORKER'], message: 'DATABASE_URL_WORKER is required when INGEST_ENABLED is true' });
    }
    if (env.PROFILES_ENABLED && !env.DATABASE_URL_WORKER) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_WORKER'], message: 'DATABASE_URL_WORKER is required when PROFILES_ENABLED is true' });
    }
    if (env.PROFILES_ENABLED && !(env.S3_ENDPOINT && env.S3_BUCKET && env.S3_ACCESS_KEY && env.S3_SECRET_KEY)) {
      ctx.addIssue({ code: 'custom', path: ['S3_ENDPOINT'], message: 'S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY and S3_SECRET_KEY are required when PROFILES_ENABLED is true' });
    }
    if (env.MATCH_ENABLED && !env.DATABASE_URL_WORKER) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_WORKER'], message: 'DATABASE_URL_WORKER is required when MATCH_ENABLED is true' });
    }
    if (env.DETAIL_ENABLED && !env.DATABASE_URL_WORKER) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_WORKER'], message: 'DATABASE_URL_WORKER is required when DETAIL_ENABLED is true' });
    }
    if (env.ENRICH_ENABLED && !env.DATABASE_URL_WORKER) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_WORKER'], message: 'DATABASE_URL_WORKER is required when ENRICH_ENABLED is true' });
    }
    if (!env.LLM_MODE) return;
    if (env.LLM_MODE === 'fake') {
      ctx.addIssue({ code: 'custom', path: ['LLM_MODE'], message: 'LLM_MODE=fake is for tests and needs injected providers' });
    }
    if (env.LLM_MODE === 'record' && env.NODE_ENV === 'production') {
      ctx.addIssue({ code: 'custom', path: ['LLM_MODE'], message: 'LLM_MODE=record is not allowed in production' });
    }
    const missing = missingLlmVars(env);
    if (missing.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['LLM_MODE'], message: `Missing LLM configuration: ${missing.join(', ')}` });
    } else {
      try {
        buildLlmConfig(env);
      } catch (error) {
        ctx.addIssue({ code: 'custom', path: ['LLM_MODE'], message: error instanceof Error ? error.message : 'Invalid LLM configuration' });
      }
    }
    if (!env.DATABASE_URL_WORKER) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL_WORKER'], message: 'DATABASE_URL_WORKER is required when LLM_MODE is set' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export function loadEnv(source: Readonly<Record<string, string | undefined>>): Env {
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(present);
  if (result.success) return result.data;

  const problems = result.error.issues.map(
    (issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`,
  );
  throw new ConfigError(`Invalid environment configuration:\n${problems.join('\n')}`);
}
