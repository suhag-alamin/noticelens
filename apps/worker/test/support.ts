import { Inject, Injectable, type INestApplicationContext, type Provider } from '@nestjs/common';
import { getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { jobPayloadSchema } from '@noticelens/shared';
import { request } from 'node:http';
import { z } from 'zod';
import { createWorkerApp } from '../src/app';
import { type Env, loadEnv } from '../src/config/env';
import { JobHandler, type JobLike } from '../src/jobs/job-handler';
import { JobRuntime } from '../src/jobs/job-runtime';
import { createLogger } from '../src/logger/logger';

export const testPayloadSchema = jobPayloadSchema.extend({ value: z.number().default(0) });

export interface HandlerProbe {
  started: string[];
  finished: string[];
  gate: Promise<void> | undefined;
  failWith: Error | undefined;
}

export function createProbe(): HandlerProbe {
  return { started: [], finished: [], gate: undefined, failWith: undefined };
}

export function recordingHandler(probe: HandlerProbe): Provider {
  @Injectable()
  class RecordingHandler extends JobHandler<typeof testPayloadSchema> {
    readonly queue = 'match' as const;
    readonly name = 'test.record';
    protected readonly schema = testPayloadSchema;

    constructor(@Inject(JobRuntime) runtime: JobRuntime) {
      super(runtime);
    }

    protected async execute(
      payload: z.infer<typeof testPayloadSchema>,
      job: JobLike,
    ): Promise<void> {
      probe.started.push(payload.jobKey);
      if (probe.failWith) throw probe.failWith;
      await probe.gate;
      probe.finished.push(job.id ?? payload.jobKey);
    }
  }
  return RecordingHandler;
}

export interface BootedWorker {
  app: INestApplicationContext;
  env: Env;
}

export async function bootWorker(
  probe: HandlerProbe,
  overrides: Record<string, string> = {},
): Promise<BootedWorker> {
  const env = loadEnv({
    NODE_ENV: 'test',
    REDIS_URL: getTestInfra().redisUrl,
    QUEUE_PREFIX: uniqueRedisPrefix(),
    METRICS_PORT: '0',
    LOG_LEVEL: 'silent',
    ...overrides,
  });
  const app = await createWorkerApp(env, createLogger({ level: 'silent' }), [
    recordingHandler(probe),
  ]);
  return { app, env };
}

export async function eventually<T>(
  read: () => Promise<T> | T,
  accept: (value: T) => boolean,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (accept(value)) return value;
    if (Date.now() > deadline)
      throw new Error(`condition not met, last value: ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export function scrape(port: number): Promise<{ status: number; body: string }> {
  return new Promise((done, reject) => {
    request({ host: '127.0.0.1', port, path: '/metrics' }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => done({ status: res.statusCode ?? 0, body }));
    })
      .on('error', reject)
      .end();
  });
}
