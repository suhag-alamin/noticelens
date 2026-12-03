import { z } from 'zod';
import { DEFAULT_BREAKER_POLICY } from './breaker';
import { DEFAULT_RETRY_POLICY } from './retry';

export const LLM_MODES = ['live', 'record', 'replay', 'fake'] as const;

const limitsSchema = z.object({
  rpm: z.number().int().positive(),
  tpm: z.number().int().positive(),
  rpd: z.number().int().positive(),
});

const providerConfigSchema = z.object({
  name: z.enum(['gemini', 'groq']),
  apiKey: z.string().min(1),
  model: z.string().min(1),
  limits: limitsSchema,
});

export const llmConfigSchema = z
  .object({
  mode: z.enum(LLM_MODES),
  allowRecord: z.boolean().default(false),
  enabled: z.boolean(),
  providers: z.array(providerConfigSchema).min(1),
  cassetteDir: z.string().min(1),
  promptsDir: z.string().min(1).default('packages/llm/prompts'),
  interactiveReserve: z.number().min(0).max(0.9).default(0.2),
  backgroundMaxWaitMs: z.number().int().nonnegative().default(15_000),
  workspaceShare: z.number().gt(0).max(1).default(0.25),
  systemShare: z.number().gt(0).max(1).default(0.4),
  timeoutMs: z
    .object({
      interactive: z.number().int().positive().default(20_000),
      background: z.number().int().positive().default(60_000),
    })
    .default({ interactive: 20_000, background: 60_000 }),
  retry: z
    .object({
      maxAttempts: z.number().int().min(1).default(DEFAULT_RETRY_POLICY.maxAttempts),
      baseMs: z.number().int().positive().default(DEFAULT_RETRY_POLICY.baseMs),
      capMs: z.number().int().positive().default(DEFAULT_RETRY_POLICY.capMs),
      maxRetryAfterMs: z.number().int().positive().default(DEFAULT_RETRY_POLICY.maxRetryAfterMs),
    })
    .default(DEFAULT_RETRY_POLICY),
  breaker: z
    .object({
      failureThreshold: z.number().int().positive().default(DEFAULT_BREAKER_POLICY.failureThreshold),
      windowMs: z.number().int().positive().default(DEFAULT_BREAKER_POLICY.windowMs),
      halfOpenAfterMs: z.number().int().positive().default(DEFAULT_BREAKER_POLICY.halfOpenAfterMs),
    })
    .default(DEFAULT_BREAKER_POLICY),
  cacheTtlSeconds: z.record(z.string(), z.number().int().positive().nullable()).default({}),
  })
  .refine((config) => config.mode !== 'record' || config.allowRecord, {
    message: 'LLM_MODE=record requires allowRecord, which must stay off in production',
    path: ['mode'],
  });

export type LlmConfig = z.infer<typeof llmConfigSchema>;
export type LlmConfigInput = z.input<typeof llmConfigSchema>;
export type ProviderConfig = z.infer<typeof providerConfigSchema>;
export type QuotaLimits = z.infer<typeof limitsSchema>;

export function parseLlmConfig(input: LlmConfigInput): LlmConfig {
  return llmConfigSchema.parse(input);
}

export function scaleLimits(limits: QuotaLimits, fraction: number): QuotaLimits {
  return {
    rpm: Math.max(1, Math.floor(limits.rpm * fraction)),
    tpm: Math.max(1, Math.floor(limits.tpm * fraction)),
    rpd: Math.max(1, Math.floor(limits.rpd * fraction)),
  };
}
