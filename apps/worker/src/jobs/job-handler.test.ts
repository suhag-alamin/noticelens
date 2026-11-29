import { jobPayloadSchema } from '@tenderlens/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MetricsService } from '../metrics/metrics.service';
import { JobHandler, type JobLike } from './job-handler';
import type { JobRuntime } from './job-runtime';

const schema = jobPayloadSchema.extend({ value: z.number() });

class RecordingHandler extends JobHandler<typeof schema> {
  readonly queue = 'match' as const;
  readonly name = 'test.record';
  protected readonly schema = schema;
  readonly seen: number[] = [];
  failWith: Error | undefined;

  protected async execute(payload: z.infer<typeof schema>): Promise<void> {
    if (this.failWith) throw this.failWith;
    this.seen.push(payload.value);
  }
}

function setup() {
  const logs: Array<{ level: string; fields: Record<string, unknown>; msg: string }> = [];
  const make = (bindings: Record<string, unknown>): unknown => {
    const entry =
      (level: string) =>
      (first: Record<string, unknown> | string, second?: string): void => {
        const [fields, msg] = typeof first === 'string' ? [{}, first] : [first, second ?? ''];
        logs.push({ level, fields: { ...bindings, ...fields }, msg });
      };
    return {
      info: entry('info'),
      error: entry('error'),
      warn: entry('warn'),
      child: (more: Record<string, unknown>) => make({ ...bindings, ...more }),
    };
  };
  const metrics = new MetricsService();
  const runtime = { logger: make({}), metrics } as unknown as JobRuntime;
  return { handler: new RecordingHandler(runtime), logs, metrics };
}

const job = (overrides: Partial<JobLike> = {}): JobLike => ({
  id: 'match.t1.p1',
  name: 'test.record',
  data: { jobKey: 'match.t1.p1', value: 7 },
  attemptsMade: 0,
  ...overrides,
});

describe('JobHandler', () => {
  it('runs the handler and logs start and finish with duration', async () => {
    const { handler, logs } = setup();
    await handler.run(job());
    expect(handler.seen).toEqual([7]);
    expect(logs.map((l) => l.msg)).toEqual(['job started', 'job finished']);
    expect(logs[1]?.fields).toMatchObject({
      queue: 'match',
      jobName: 'test.record',
      jobId: 'match.t1.p1',
      durationMs: expect.any(Number),
    });
  });

  it('rejects a payload without a jobKey and does not execute', async () => {
    const { handler } = setup();
    await expect(handler.run(job({ data: { value: 1 } }))).rejects.toThrow();
    expect(handler.seen).toEqual([]);
  });

  it('rejects a job whose id differs from its jobKey', async () => {
    const { handler } = setup();
    await expect(handler.run(job({ id: 'other-id' }))).rejects.toThrow(/jobKey/);
    expect(handler.seen).toEqual([]);
  });

  it('records the failure, logs it and rethrows', async () => {
    const { handler, logs, metrics } = setup();
    handler.failWith = new Error('upstream down');
    await expect(handler.run(job())).rejects.toThrow('upstream down');
    expect(logs.at(-1)).toMatchObject({ level: 'error', msg: 'job failed' });
    const text = await metrics.registry.metrics();
    expect(text).toMatch(/job_failures_total\{[^}]*queue="match"[^}]*\} 1/);
    expect(text).toContain('job_duration_seconds_count');
  });

  it('never logs the payload', async () => {
    const { handler, logs } = setup();
    await handler.run(job({ data: { jobKey: 'match.t1.p1', value: 424242 } }));
    expect(JSON.stringify(logs)).not.toContain('424242');
  });
});
