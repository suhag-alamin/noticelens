import { describe, expect, test } from 'vitest';
import { buildLlmConfig, llmEnvSchema, missingLlmVars } from './env';

const complete = {
  LLM_MODE: 'live',
  GEMINI_API_KEY: 'g-key',
  GROQ_API_KEY: 'q-key',
  LLM_PRIMARY_MODEL: 'gem-model',
  LLM_FALLBACK_MODEL: 'groq-model',
  LLM_GEMINI_RPM: '10',
  LLM_GEMINI_TPM: '250000',
  LLM_GEMINI_RPD: '250',
  LLM_GROQ_RPM: '30',
  LLM_GROQ_TPM: '6000',
  LLM_GROQ_RPD: '1000',
};

const parse = (source: Record<string, string>) => llmEnvSchema.parse(source);
const without = (source: Record<string, string>, ...names: string[]): Record<string, string> =>
  Object.fromEntries(Object.entries(source).filter(([key]) => !names.includes(key)));

describe('buildLlmConfig', () => {
  test('returns null when LLM_MODE is not set', () => {
    expect(buildLlmConfig(parse({}))).toBeNull();
  });

  test('applies 80 percent of the published limits as working limits', () => {
    const config = buildLlmConfig(parse(complete));
    expect(config?.providers.map((p) => [p.name, p.limits])).toEqual([
      ['gemini', { rpm: 8, tpm: 200_000, rpd: 200 }],
      ['groq', { rpm: 24, tpm: 4_800, rpd: 800 }],
    ]);
  });

  test('uses documented defaults for shares, wait and directories', () => {
    expect(buildLlmConfig(parse(complete))).toMatchObject({
      enabled: true,
      allowRecord: false,
      workspaceShare: 0.25,
      systemShare: 0.4,
      backgroundMaxWaitMs: 15_000,
      cassetteDir: 'eval/cassettes',
    });
  });

  test('names every missing variable in one error', () => {
    const env = parse({ LLM_MODE: 'live', GEMINI_API_KEY: 'k' });
    expect(missingLlmVars(env)).toEqual(
      expect.arrayContaining(['LLM_PRIMARY_MODEL', 'LLM_GEMINI_RPM', 'LLM_GEMINI_TPM', 'LLM_GEMINI_RPD']),
    );
    expect(() => buildLlmConfig(env)).toThrow(/LLM_PRIMARY_MODEL/);
  });

  test('the fallback provider is optional but must be complete when its model is set', () => {
    const withoutGroq = without(complete, 'LLM_FALLBACK_MODEL', 'GROQ_API_KEY');
    expect(buildLlmConfig(parse(withoutGroq))?.providers).toHaveLength(1);
    expect(missingLlmVars(parse({ ...withoutGroq, LLM_FALLBACK_MODEL: 'x' }))).toContain('GROQ_API_KEY');
  });

  test('replay mode needs no api keys', () => {
    const noKeys = without(complete, 'GEMINI_API_KEY', 'GROQ_API_KEY');
    expect(buildLlmConfig(parse({ ...noKeys, LLM_MODE: 'replay' }))?.providers).toHaveLength(2);
  });

  test('record mode is rejected unless LLM_ALLOW_RECORD is true', () => {
    expect(() => buildLlmConfig(parse({ ...complete, LLM_MODE: 'record' }))).toThrow(/allowRecord/);
    expect(buildLlmConfig(parse({ ...complete, LLM_MODE: 'record', LLM_ALLOW_RECORD: 'true' }))?.mode).toBe('record');
  });

  test('rejects malformed values', () => {
    expect(() => parse({ ...complete, LLM_GEMINI_RPM: '-1' })).toThrow();
    expect(() => parse({ ...complete, LLM_ENABLED: 'yes' })).toThrow();
    expect(() => parse({ ...complete, LLM_WORKSPACE_SHARE: '2' })).toThrow();
  });
});
