import { z } from 'zod';
import { LLM_MODES, parseLlmConfig, scaleLimits } from './config';
import type { LlmConfig, ProviderConfig, QuotaLimits } from './config';

const WORKING_LIMIT_FRACTION = 0.8;
const UNUSED_API_KEY = 'unused';

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');
const limit = z.coerce.number().int().positive().optional();
const share = z.coerce.number().gt(0).max(1);

export const llmEnvShape = {
  LLM_MODE: z.enum(LLM_MODES).optional(),
  LLM_ENABLED: booleanFlag.default(true),
  LLM_ALLOW_RECORD: booleanFlag.default(false),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  LLM_PRIMARY_MODEL: z.string().min(1).optional(),
  LLM_FALLBACK_MODEL: z.string().min(1).optional(),
  LLM_GEMINI_RPM: limit,
  LLM_GEMINI_TPM: limit,
  LLM_GEMINI_RPD: limit,
  LLM_GROQ_RPM: limit,
  LLM_GROQ_TPM: limit,
  LLM_GROQ_RPD: limit,
  LLM_BACKGROUND_MAX_WAIT_MS: z.coerce.number().int().nonnegative().default(15_000),
  LLM_WORKSPACE_SHARE: share.default(0.25),
  LLM_SYSTEM_SHARE: share.default(0.4),
  LLM_PROMPTS_DIR: z.string().min(1).default('packages/llm/prompts'),
  LLM_CASSETTE_DIR: z.string().min(1).default('eval/cassettes'),
};

export const llmEnvSchema = z.object(llmEnvShape);
export type LlmEnv = z.infer<typeof llmEnvSchema>;

interface ProviderEnv {
  name: ProviderConfig['name'];
  keyVar: 'GEMINI_API_KEY' | 'GROQ_API_KEY';
  modelVar: 'LLM_PRIMARY_MODEL' | 'LLM_FALLBACK_MODEL';
  required: boolean;
  limits: readonly ['LLM_GEMINI_RPM' | 'LLM_GROQ_RPM', 'LLM_GEMINI_TPM' | 'LLM_GROQ_TPM', 'LLM_GEMINI_RPD' | 'LLM_GROQ_RPD'];
}

const PROVIDERS: readonly ProviderEnv[] = [
  {
    name: 'gemini',
    keyVar: 'GEMINI_API_KEY',
    modelVar: 'LLM_PRIMARY_MODEL',
    required: true,
    limits: ['LLM_GEMINI_RPM', 'LLM_GEMINI_TPM', 'LLM_GEMINI_RPD'],
  },
  {
    name: 'groq',
    keyVar: 'GROQ_API_KEY',
    modelVar: 'LLM_FALLBACK_MODEL',
    required: false,
    limits: ['LLM_GROQ_RPM', 'LLM_GROQ_TPM', 'LLM_GROQ_RPD'],
  },
];

const usesNetwork = (mode: LlmEnv['LLM_MODE']): boolean => mode === 'live' || mode === 'record';

export function missingLlmVars(env: LlmEnv): string[] {
  if (!env.LLM_MODE) {
    return [];
  }
  const missing: string[] = [];
  for (const provider of PROVIDERS) {
    const wanted = provider.required || env[provider.modelVar] !== undefined;
    if (!wanted) {
      continue;
    }
    if (usesNetwork(env.LLM_MODE) && env[provider.keyVar] === undefined) {
      missing.push(provider.keyVar);
    }
    if (env[provider.modelVar] === undefined) {
      missing.push(provider.modelVar);
    }
    missing.push(...provider.limits.filter((name) => env[name] === undefined));
  }
  return missing;
}

export function buildLlmConfig(env: LlmEnv): LlmConfig | null {
  if (!env.LLM_MODE) {
    return null;
  }
  const missing = missingLlmVars(env);
  if (missing.length > 0) {
    throw new Error(`Missing LLM configuration: ${missing.join(', ')}`);
  }
  const providers = PROVIDERS.flatMap((provider): ProviderConfig[] => {
    const model = env[provider.modelVar];
    const [rpm, tpm, rpd] = provider.limits.map((name) => env[name]);
    if (model === undefined || rpm === undefined || tpm === undefined || rpd === undefined) {
      return [];
    }
    const published: QuotaLimits = { rpm, tpm, rpd };
    return [
      {
        name: provider.name,
        apiKey: env[provider.keyVar] ?? UNUSED_API_KEY,
        model,
        limits: scaleLimits(published, WORKING_LIMIT_FRACTION),
      },
    ];
  });
  return parseLlmConfig({
    mode: env.LLM_MODE,
    enabled: env.LLM_ENABLED,
    allowRecord: env.LLM_ALLOW_RECORD,
    providers,
    cassetteDir: env.LLM_CASSETTE_DIR,
    promptsDir: env.LLM_PROMPTS_DIR,
    backgroundMaxWaitMs: env.LLM_BACKGROUND_MAX_WAIT_MS,
    workspaceShare: env.LLM_WORKSPACE_SHARE,
    systemShare: env.LLM_SYSTEM_SHARE,
  });
}
