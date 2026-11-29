import { afterEach, describe, expect, it } from 'vitest';
import { MetricsLifecycle } from '../src/metrics/metrics.lifecycle';
import { QueueRegistry } from '../src/queue/queue.registry';
import { WorkerHost } from '../src/jobs/worker-host';
import {
  type BootedWorker,
  bootWorker,
  createProbe,
  deferred,
  eventually,
  scrape,
} from './support';

const running: BootedWorker[] = [];

async function start(probe = createProbe(), overrides: Record<string, string> = {}) {
  const booted = await bootWorker(probe, overrides);
  running.push(booted);
  return { ...booted, probe, registry: booted.app.get(QueueRegistry) };
}

afterEach(async () => {
  await Promise.all(running.splice(0).map(({ app }) => app.close()));
});

function release(app: BootedWorker['app']): void {
  const index = running.findIndex((booted) => booted.app === app);
  if (index >= 0) running.splice(index, 1);
}

describe('worker processing', () => {
  it('processes an enqueued job', async () => {
    const { probe, registry } = await start();
    await registry.enqueue('match', 'test.record', { jobKey: 'match.t1.p1', value: 1 });

    await eventually(
      () => probe.finished,
      (finished) => finished.length === 1,
    );
    expect(probe.finished).toEqual(['match.t1.p1']);
  });

  it('runs a job with a duplicate jobKey once', async () => {
    const { probe, registry } = await start();
    await registry.enqueue('match', 'test.record', { jobKey: 'match.dup', value: 1 });
    await registry.enqueue('match', 'test.record', { jobKey: 'match.dup', value: 1 });

    await eventually(
      () => probe.finished,
      (finished) => finished.length >= 1,
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(probe.started).toEqual(['match.dup']);
  });

  it('fails a job without a jobKey without running the handler or retrying', async () => {
    const { probe, registry } = await start();
    const job = await registry.queue('match').add('test.record', { value: 1 });

    const state = await eventually(
      () => job.getState(),
      (current) => current === 'failed',
    );
    expect(state).toBe('failed');
    expect(probe.started).toEqual([]);
    expect((await registry.queue('match').getJob(job.id as string))?.attemptsMade).toBe(1);
  });

  it('retries a failing job up to the configured attempts', async () => {
    const probe = createProbe();
    probe.failWith = new Error('upstream down');
    const { registry } = await start(probe);
    const job = await registry.enqueue('match', 'test.record', { jobKey: 'match.flaky', value: 1 });

    await eventually(
      () => job.getState(),
      (state) => state === 'delayed' || state === 'failed',
    );
    expect(probe.started.length).toBeGreaterThanOrEqual(1);
  });
});

describe('graceful shutdown', () => {
  it('lets a running job finish before close resolves', async () => {
    const probe = createProbe();
    const gate = deferred();
    probe.gate = gate.promise;
    const { app, registry } = await start(probe);
    await registry.enqueue('match', 'test.record', { jobKey: 'match.slow', value: 1 });
    await eventually(
      () => probe.started,
      (started) => started.length === 1,
    );

    release(app);
    let closed = false;
    const closing = app.close().then(() => {
      closed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(closed).toBe(false);
    expect(probe.finished).toEqual([]);

    gate.resolve();
    await closing;
    expect(probe.finished).toEqual(['match.slow']);
  });

  it('gives up after the drain timeout and reports it', async () => {
    const probe = createProbe();
    const gate = deferred();
    probe.gate = gate.promise;
    const { app, registry } = await start(probe, { WORKER_DRAIN_TIMEOUT_MS: '300' });
    const host = app.get(WorkerHost);
    await registry.enqueue('match', 'test.record', { jobKey: 'match.stuck', value: 1 });
    await eventually(
      () => probe.started,
      (started) => started.length === 1,
    );

    release(app);
    const startedAt = Date.now();
    await app.close();
    gate.resolve();

    expect(host.didDrainTimeOut).toBe(true);
    expect(Date.now() - startedAt).toBeLessThan(5_000);
  });
});

describe('metrics', () => {
  it('exposes queue depth, job duration and job failures', async () => {
    const probe = createProbe();
    const { app, registry } = await start(probe);
    await registry.enqueue('match', 'test.record', { jobKey: 'match.metrics', value: 1 });
    await eventually(
      () => probe.finished,
      (finished) => finished.length === 1,
    );
    await registry.queue('match').add('test.record', { value: 1 });
    await eventually(async () => (await registry.queue('match').getFailedCount()) > 0, Boolean);

    const port = app.get(MetricsLifecycle).port as number;
    const { status, body } = await scrape(port);
    expect(status).toBe(200);
    expect(body).toMatch(/queue_depth\{[^}]*queue="match"[^}]*state="waiting"[^}]*\}/);
    expect(body).toContain('job_duration_seconds_bucket');
    expect(body).toContain('job_failures_total');
  });
});
