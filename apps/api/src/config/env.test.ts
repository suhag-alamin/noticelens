import { describe, expect, it } from 'vitest';
import { ConfigError, loadEnv } from './env';

const valid = {
  DATABASE_URL: 'postgresql://app_user:pw@localhost:5432/noticelens',
  REDIS_URL: 'redis://localhost:6379',
  APP_URL: 'http://localhost:3000',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults to a minimal valid environment', () => {
    const env = loadEnv(valid);
    expect(env).toMatchObject({
      NODE_ENV: 'production',
      PORT: 4000,
      LOG_LEVEL: 'info',
      METRICS_HOST: '127.0.0.1',
      METRICS_PORT: 9464,
    });
  });

  it('coerces numeric values', () => {
    expect(loadEnv({ ...valid, PORT: '4100', METRICS_PORT: '9999' })).toMatchObject({
      PORT: 4100,
      METRICS_PORT: 9999,
    });
  });

  it('throws a ConfigError naming each invalid variable', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(ConfigError);
    try {
      loadEnv({ PORT: 'abc' });
    } catch (error) {
      const message = (error as ConfigError).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('REDIS_URL');
      expect(message).toContain('PORT');
    }
  });

  it('never echoes values in the error message', () => {
    try {
      loadEnv({ ...valid, DATABASE_URL: 'not-a-url-with-secret-pw' });
    } catch (error) {
      expect((error as ConfigError).message).not.toContain('secret-pw');
    }
  });

  it('rejects an unknown log level', () => {
    expect(() => loadEnv({ ...valid, LOG_LEVEL: 'loud' })).toThrow(ConfigError);
  });

  it('refuses to start without an app url or auth secret', () => {
    expect(() => loadEnv({ ...valid, APP_URL: undefined })).toThrow(/APP_URL/);
    expect(() => loadEnv({ ...valid, BETTER_AUTH_SECRET: undefined })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });

  it('rejects a short auth secret', () => {
    expect(() => loadEnv({ ...valid, BETTER_AUTH_SECRET: 'short' })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it('requires google credentials as a pair', () => {
    expect(() => loadEnv({ ...valid, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(loadEnv({ ...valid, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' })).toMatchObject({
      GOOGLE_CLIENT_ID: 'id',
    });
    expect(loadEnv(valid).GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('defaults the queue prefix', () => {
    expect(loadEnv(valid).QUEUE_PREFIX).toBe('noticelens');
  });

  it('defaults the per ip auth limit to 20 a minute and accepts an override', () => {
    expect(loadEnv(valid).AUTH_IP_RATE_LIMIT).toBe(20);
    expect(loadEnv({ ...valid, AUTH_IP_RATE_LIMIT: '200' }).AUTH_IP_RATE_LIMIT).toBe(200);
    expect(() => loadEnv({ ...valid, AUTH_IP_RATE_LIMIT: '0' })).toThrow(/AUTH_IP_RATE_LIMIT/);
  });

  it('defaults the chat settings and leaves the LLM off', () => {
    const env = loadEnv(valid);
    expect(env.CHAT_MIN_SIMILARITY).toBe(0.8);
    expect(env.CHAT_QUESTIONS_PER_MINUTE).toBe(12);
    expect(env.LLM_MODE).toBeUndefined();
    expect(env.DATABASE_URL_WORKER).toBeUndefined();
  });

  it('rejects a similarity threshold outside 0 to 1', () => {
    expect(() => loadEnv({ ...valid, CHAT_MIN_SIMILARITY: '1.5' })).toThrow(/CHAT_MIN_SIMILARITY/);
  });

  it('needs the worker database url when an LLM mode is set', () => {
    expect(() => loadEnv({ ...valid, LLM_MODE: 'fake' })).toThrow(/DATABASE_URL_WORKER/);
    expect(
      loadEnv({ ...valid, LLM_MODE: 'fake', DATABASE_URL_WORKER: 'postgresql://w:pw@localhost:5432/noticelens' })
        .LLM_MODE,
    ).toBe('fake');
  });
});
