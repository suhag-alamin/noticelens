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
      QUEUE_PREFIX: 'tenderlens',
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
        EMAIL_FROM: 'TenderLens <a@b.co>',
      }).MAIL_TRANSPORT,
    ).toBe('resend');
  });

  it('rejects an unknown mail transport', () => {
    expect(() => loadEnv({ ...valid, MAIL_TRANSPORT: 'sendgrid' })).toThrow(ConfigError);
  });
});
