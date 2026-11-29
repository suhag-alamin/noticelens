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
});
