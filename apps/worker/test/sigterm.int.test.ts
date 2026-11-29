import { type ChildProcess, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bundle } from '@tenderlens/config/build';
import { getTestInfra, uniqueRedisPrefix } from '@tenderlens/db/test';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SAMPLE_JOB_NAME, SAMPLE_QUEUE } from '../src/jobs/sample.handler';
import { eventually } from './support';

const workerRoot = fileURLToPath(new URL('..', import.meta.url));
const outfile = 'dist/sigterm-test/main.js';
const SLOW_JOB_MS = 2_500;

interface Running {
  child: ChildProcess;
  lines: string[];
  exit: Promise<number | null>;
}

function launch(env: Record<string, string>): Running {
  const child = spawn(process.execPath, [outfile], {
    cwd: workerRoot,
    env: { PATH: process.env['PATH'] ?? '', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const lines: string[] = [];
  let buffer = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    buffer += chunk.toString();
    const parts = buffer.split('\n');
    buffer = parts.pop() ?? '';
    lines.push(...parts.filter(Boolean));
  });
  const exit = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)));
  return { child, lines, exit };
}

const hasLine = (lines: string[], text: string): boolean => lines.some((l) => l.includes(text));

describe('worker process', () => {
  const redisUrl = getTestInfra().redisUrl;
  const prefix = uniqueRedisPrefix();
  let connection: Redis;
  let queue: Queue;
  let running: Running | undefined;

  beforeAll(async () => {
    await bundle({ cwd: workerRoot, outfile });
    connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue(SAMPLE_QUEUE, { connection, prefix });
  });

  afterAll(async () => {
    running?.child.kill('SIGKILL');
    await queue.close();
    connection.disconnect();
  });

  it('finishes the running job before exiting on SIGTERM', async () => {
    running = launch({
      REDIS_URL: redisUrl,
      QUEUE_PREFIX: prefix,
      ENABLE_SAMPLE_JOB: 'true',
      METRICS_PORT: '0',
      LOG_LEVEL: 'info',
      WORKER_DRAIN_TIMEOUT_MS: '20000',
    });
    await eventually(
      () => running?.lines ?? [],
      (lines) => hasLine(lines, 'worker ready'),
    );

    const jobKey = 'system.sample.sigterm';
    await queue.add(SAMPLE_JOB_NAME, { jobKey, durationMs: SLOW_JOB_MS }, { jobId: jobKey });
    await eventually(
      () => running?.lines ?? [],
      (lines) => hasLine(lines, 'job started'),
    );

    running.child.kill('SIGTERM');
    const code = await running.exit;

    expect(code).toBe(0);
    const finished = running.lines.findIndex((l) => l.includes('job finished'));
    const drained = running.lines.findIndex((l) => l.includes('workers drained'));
    expect(finished).toBeGreaterThan(-1);
    expect(drained).toBeGreaterThan(finished);
    expect(await (await queue.getJob(jobKey))?.getState()).toBe('completed');
  });
});
