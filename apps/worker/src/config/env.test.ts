import { describe, expect, it } from 'vitest';
import { ConfigError, loadEnv } from './env';

const valid = { REDIS_URL: 'redis://localhost:6379' };

describe('loadEnv', () => {
  it('applies defaults', () => {
    expect(loadEnv(valid)).toMatchObject({
      NODE_ENV: 'production',
      LOG_LEVEL: 'info',
      METRICS_HOST: '127.0.0.1',
      METRICS_PORT: 9465,
      WORKER_DRAIN_TIMEOUT_MS: 60_000,
      QUEUE_PREFIX: 'noticelens',
      ENABLE_SAMPLE_JOB: false,
    });
  });

  it('parses the sample job flag strictly', () => {
    expect(loadEnv({ ...valid, ENABLE_SAMPLE_JOB: 'true' }).ENABLE_SAMPLE_JOB).toBe(true);
    expect(loadEnv({ ...valid, ENABLE_SAMPLE_JOB: 'false' }).ENABLE_SAMPLE_JOB).toBe(false);
    expect(() => loadEnv({ ...valid, ENABLE_SAMPLE_JOB: 'yes' })).toThrow(ConfigError);
  });

  it('requires a redis url and names it in the error', () => {
    expect(() => loadEnv({})).toThrow(/REDIS_URL/);
  });

  it('rejects a non positive drain timeout', () => {
    expect(() => loadEnv({ ...valid, WORKER_DRAIN_TIMEOUT_MS: '0' })).toThrow(ConfigError);
  });

  it('defaults to the local smtp transport', () => {
    expect(loadEnv(valid)).toMatchObject({
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: 1025,
    });
  });

  it('requires an api key and sender for the resend transport', () => {
    expect(() => loadEnv({ ...valid, MAIL_TRANSPORT: 'resend' })).toThrow(/RESEND_API_KEY/);
    expect(
      loadEnv({
        ...valid,
        MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: 're_x',
        EMAIL_FROM: 'NoticeLens <a@b.co>',
      }).MAIL_TRANSPORT,
    ).toBe('resend');
  });

  it('rejects an unknown mail transport', () => {
    expect(() => loadEnv({ ...valid, MAIL_TRANSPORT: 'sendgrid' })).toThrow(ConfigError);
  });

  it('leaves the llm gateway off when LLM_MODE is not set', () => {
    const env = loadEnv(valid);
    expect(env.LLM_MODE).toBeUndefined();
    expect(env).toMatchObject({ EMBEDDINGS_WARM: false, LLM_ENABLED: true });
  });

  it('requires the llm limits, models and worker database when LLM_MODE is set', () => {
    expect(() => loadEnv({ ...valid, LLM_MODE: 'replay' })).toThrow(/LLM_PRIMARY_MODEL/);
    const complete = {
      ...valid,
      LLM_MODE: 'replay',
      LLM_PRIMARY_MODEL: 'm',
      LLM_GEMINI_RPM: '10',
      LLM_GEMINI_TPM: '250000',
      LLM_GEMINI_RPD: '250',
    };
    expect(() => loadEnv(complete)).toThrow(/DATABASE_URL_WORKER/);
    expect(loadEnv({ ...complete, DATABASE_URL_WORKER: 'postgresql://u:p@localhost:5442/db' }).LLM_MODE).toBe('replay');
  });

  it('rejects record mode without the explicit allow flag', () => {
    const record = {
      ...valid,
      NODE_ENV: 'development',
      LLM_MODE: 'record',
      GEMINI_API_KEY: 'k',
      LLM_PRIMARY_MODEL: 'm',
      LLM_GEMINI_RPM: '10',
      LLM_GEMINI_TPM: '250000',
      LLM_GEMINI_RPD: '250',
      DATABASE_URL_WORKER: 'postgresql://u:p@localhost:5442/db',
    };
    expect(() => loadEnv(record)).toThrow(/allowRecord/);
    expect(loadEnv({ ...record, LLM_ALLOW_RECORD: 'true' }).LLM_ALLOW_RECORD).toBe(true);
  });

  it('rejects fake and, in production, record mode', () => {
    const base = {
      ...valid,
      LLM_PRIMARY_MODEL: 'm',
      LLM_GEMINI_RPM: '10',
      LLM_GEMINI_TPM: '250000',
      LLM_GEMINI_RPD: '250',
      DATABASE_URL_WORKER: 'postgresql://u:p@localhost:5442/db',
    };
    expect(() => loadEnv({ ...base, LLM_MODE: 'fake' })).toThrow(/fake/);
    const record = { ...base, LLM_MODE: 'record', GEMINI_API_KEY: 'k', LLM_ALLOW_RECORD: 'true' };
    expect(loadEnv({ ...record, NODE_ENV: 'development' }).LLM_MODE).toBe('record');
    expect(() => loadEnv({ ...record, NODE_ENV: 'production' })).toThrow(/not allowed in production/);
  });

  it('requires a local only embedding model in production and a pinned commit hash', () => {
    expect(() => loadEnv({ ...valid, EMBEDDINGS_WARM: 'true' })).toThrow(/HF_LOCAL_ONLY/);
    expect(loadEnv({ ...valid, EMBEDDINGS_WARM: 'true', HF_LOCAL_ONLY: 'true' }).HF_LOCAL_ONLY).toBe(true);
    expect(loadEnv({ ...valid, NODE_ENV: 'development', EMBEDDINGS_WARM: 'true' }).EMBEDDINGS_WARM).toBe(true);
    expect(() => loadEnv({ ...valid, EMBEDDING_REVISION: 'main' })).toThrow(/EMBEDDING_REVISION/);
  });

  describe('enrichment', () => {
    it('is off by default and needs the worker database url when enabled', () => {
      expect(loadEnv(valid).ENRICH_ENABLED).toBe(false);
      expect(() => loadEnv({ ...valid, ENRICH_ENABLED: 'true' })).toThrow(/DATABASE_URL_WORKER/);
      expect(
        loadEnv({ ...valid, ENRICH_ENABLED: 'true', DATABASE_URL_WORKER: 'postgresql://u:p@localhost:5432/db' })
          .ENRICH_ENABLED,
      ).toBe(true);
    });
  });

  describe('ingestion', () => {
    it('is off by default with the documented TED defaults', () => {
      expect(loadEnv(valid)).toMatchObject({
        INGEST_ENABLED: false,
        TED_API_URL: 'https://api.ted.europa.eu/v3/notices/search',
        TED_RATE_PER_SEC: 1,
        INGEST_INITIAL_LOOKBACK_DAYS: 3,
      });
    });

    it('needs the worker database url when enabled', () => {
      expect(() => loadEnv({ ...valid, INGEST_ENABLED: 'true' })).toThrow(/DATABASE_URL_WORKER/);
      expect(
        loadEnv({ ...valid, INGEST_ENABLED: 'true', DATABASE_URL_WORKER: 'postgresql://u:p@localhost:5432/db' })
          .INGEST_ENABLED,
      ).toBe(true);
    });

    it('only accepts the TED api host', () => {
      expect(() => loadEnv({ ...valid, TED_API_URL: 'https://evil.example.com/v3/notices/search' })).toThrow(/TED_API_URL/);
      expect(() => loadEnv({ ...valid, TED_API_URL: 'http://api.ted.europa.eu/v3/notices/search' })).toThrow(/TED_API_URL/);
    });

    it('rejects a non positive rate and a silly lookback', () => {
      expect(() => loadEnv({ ...valid, TED_RATE_PER_SEC: '0' })).toThrow(ConfigError);
      expect(() => loadEnv({ ...valid, INGEST_INITIAL_LOOKBACK_DAYS: '0' })).toThrow(ConfigError);
    });
  });
});
