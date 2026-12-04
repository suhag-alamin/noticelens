import { QuotaDeferred } from '@noticelens/llm';
import { jobPayloadSchema } from '@noticelens/shared';
import { DelayedError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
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

class SchedulerHandler extends RecordingHandler {
  protected override readonly schedulerJobs = true;
}

function setup(HandlerClass: typeof RecordingHandler = RecordingHandler) {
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
  return { handler: new HandlerClass(runtime), logs, metrics };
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

  it('accepts a scheduler generated job id when the handler opts in', async () => {
    const { handler } = setup(SchedulerHandler);

    await handler.run(job({ id: 'repeat:hourly:1767434820000' }));

    expect(handler.seen).toEqual([7]);
  });

  it('still requires a valid jobKey for scheduler handlers', async () => {
    const { handler } = setup(SchedulerHandler);

    await expect(handler.run(job({ id: 'repeat:x', data: { value: 1 } }))).rejects.toThrow();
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

  it('moves the job to delayed on QuotaDeferred without counting a failure', async () => {
    const { handler, logs, metrics } = setup();
    handler.failWith = new QuotaDeferred(30_000);
    const moveToDelayed = vi.fn().mockResolvedValue(undefined);
    const before = Date.now();

    await expect(handler.run(job({ moveToDelayed }), 'token-1')).rejects.toBeInstanceOf(
      DelayedError,
    );

    expect(moveToDelayed).toHaveBeenCalledTimes(1);
    const [timestamp, token] = moveToDelayed.mock.calls[0] as [number, string];
    expect(timestamp).toBeGreaterThanOrEqual(before + 30_000);
    expect(token).toBe('token-1');
    expect(logs.map((l) => l.msg)).toContain('job deferred by quota');
    expect(await metrics.registry.metrics()).not.toMatch(/job_failures_total\{[^}]*\} 1/);
  });

  it('calls moveToDelayed with the job as this, as BullMQ requires', async () => {
    const { handler } = setup();
    handler.failWith = new QuotaDeferred(1_000);
    const seenThis: unknown[] = [];
    const realJob = {
      ...job(),
      moveToDelayed(this: unknown): Promise<void> {
        seenThis.push(this);
        return Promise.resolve();
      },
    };

    await expect(handler.run(realJob, 't')).rejects.toBeInstanceOf(DelayedError);

    expect(seenThis).toEqual([realJob]);
  });

  it('rethrows QuotaDeferred when the job cannot be delayed', async () => {
    const { handler } = setup();
    handler.failWith = new QuotaDeferred(5_000);
    await expect(handler.run(job())).rejects.toBeInstanceOf(QuotaDeferred);
  });
});
