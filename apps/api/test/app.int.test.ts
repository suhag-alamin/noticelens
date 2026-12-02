import { request as httpRequest } from 'node:http';
import { Controller, Get } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { createIsolatedDatabase, getTestInfra } from '@noticelens/db/test';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/app';
import { type Env, loadEnv } from '../src/config/env';
import { createLogger } from '../src/logger/logger';
import { MetricsLifecycle } from '../src/metrics/metrics.lifecycle';

@Controller('test')
class FixtureController {
  @Get('boom')
  boom(): never {
    throw new Error('secret internal detail');
  }

  @Get('invalid')
  invalid(): never {
    z.object({ name: z.string() }).parse({});
    throw new Error('unreachable');
  }
}

interface Booted {
  app: NestFastifyApplication;
  databaseUrl: string;
  metricsPort: number;
}

const cleanups: Array<() => Promise<void>> = [];

async function boot(overrides: Record<string, string> = {}): Promise<Booted> {
  const infra = getTestInfra();
  const database = await createIsolatedDatabase(infra);
  const env: Env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    REDIS_URL: infra.redisUrl,
    APP_URL: 'http://localhost:3000',
    BETTER_AUTH_SECRET: 'integration-test-secret-integration-test-secret',
    METRICS_PORT: '0',
    LOG_LEVEL: 'silent',
    ...overrides,
  });
  const logger = createLogger({ level: 'silent' });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(env, logger)],
    controllers: [FixtureController],
  }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env, logger), {
    rawBody: true,
  });
  configureApp(app, env);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  cleanups.push(async () => {
    await app.close();
    await database.drop();
  });
  return { app, databaseUrl: database.url, metricsPort: app.get(MetricsLifecycle).port ?? 0 };
}

function scrape(port: number, path = '/metrics'): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    httpRequest({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    })
      .on('error', reject)
      .end();
  });
}

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

describe('health', () => {
  it('reports liveness', async () => {
    const { app } = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/health/live' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('reports readiness when database, redis and migrations are fine', async () => {
    const { app } = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      status: 'ok',
      checks: { database: 'ok', redis: 'ok', migrations: 'ok' },
    });
  });

  it('returns 503 when redis is unreachable', async () => {
    const { app } = await boot({ REDIS_URL: 'redis://127.0.0.1:1' });
    const res = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
    expect(res.statusCode).toBe(503);
    expect(res.json().checks).toMatchObject({ database: 'ok', redis: 'fail' });
  });

  it('returns 503 when a migration is unfinished', async () => {
    const { app, databaseUrl } = await boot();
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(
      "insert into _prisma_migrations (id, checksum, migration_name) values ('pending', 'x', '20261201000000_pending')",
    );
    await client.end();

    const res = await app.inject({ method: 'GET', url: '/api/v1/health/ready' });
    expect(res.statusCode).toBe(503);
    expect(res.json().checks).toMatchObject({ migrations: 'fail' });
  });
});

describe('request id', () => {
  it('generates one and echoes it', async () => {
    const { app } = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/health/live' });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('propagates a caller supplied id', async () => {
    const { app } = await boot();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/health/live',
      headers: { 'x-request-id': 'edge-abc-123' },
    });
    expect(res.headers['x-request-id']).toBe('edge-abc-123');
  });
});

describe('error responses', () => {
  it('shapes unknown routes as NOT_FOUND with the request id', async () => {
    const { app } = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: expect.any(String),
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('hides internal error detail', async () => {
    const { app } = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/test/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('INTERNAL');
    expect(res.body).not.toContain('secret internal detail');
    expect(res.body).not.toContain('at ');
  });

  it('maps zod failures to VALIDATION_FAILED', async () => {
    const { app } = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/test/invalid' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
  });
});

describe('metrics and docs', () => {
  it('serves metrics only on the internal listener', async () => {
    const { app, metricsPort } = await boot();
    await app.inject({ method: 'GET', url: '/api/v1/health/live' });

    const internal = await scrape(metricsPort);
    expect(internal.status).toBe(200);
    expect(internal.body).toContain('http_request_duration_seconds_count');
    expect(internal.body).toContain('route="/api/v1/health/live"');

    for (const url of ['/metrics', '/api/v1/metrics']) {
      const publicRes = await app.inject({ method: 'GET', url });
      expect(publicRes.statusCode).toBe(404);
    }
  });

  it('serves OpenAPI docs in development only', async () => {
    const dev = await boot({ NODE_ENV: 'development' });
    expect((await dev.app.inject({ method: 'GET', url: '/api/docs' })).statusCode).toBe(200);

    const prod = await boot({ NODE_ENV: 'production' });
    expect((await prod.app.inject({ method: 'GET', url: '/api/docs' })).statusCode).toBe(404);
  });
});
