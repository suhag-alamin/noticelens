import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobStatusDto } from '@noticelens/shared';
import { JobWaitError, waitForJob, type JobWaitDeps } from './job-wait';

const done: JobStatusDto = { jobId: 'j1', status: 'completed', result: null, error: null };
const running: JobStatusDto = { jobId: 'j1', status: 'running', result: null, error: null };
const failed: JobStatusDto = {
  jobId: 'j1',
  status: 'failed',
  result: null,
  error: { code: 'EMPTY', message: 'No text.' },
};

function deps(overrides: Partial<JobWaitDeps> = {}): JobWaitDeps {
  return {
    fetchStatus: vi.fn(async () => running),
    subscribe: vi.fn(() => () => undefined),
    intervalMs: 1_000,
    timeoutMs: 10_000,
    ...overrides,
  };
}

describe('FR-PRF-01 waitForJob', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves from a pushed event without waiting for the next poll', async () => {
    let push: (job: JobStatusDto) => void = () => undefined;
    const unsubscribe = vi.fn();
    const pending = waitForJob(
      deps({
        subscribe: (onEvent) => {
          push = onEvent;
          return unsubscribe;
        },
      }),
      'j1',
    );
    await vi.advanceTimersByTimeAsync(10);
    push(done);
    await expect(pending).resolves.toEqual(done);
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('ignores events for other jobs', async () => {
    let push: (job: JobStatusDto) => void = () => undefined;
    const fetchStatus = vi.fn(async () => running);
    const pending = waitForJob(
      deps({
        fetchStatus,
        subscribe: (onEvent) => {
          push = onEvent;
          return () => undefined;
        },
      }),
      'j1',
    );
    push({ ...done, jobId: 'other' });
    await vi.advanceTimersByTimeAsync(1_000);
    fetchStatus.mockResolvedValue(done);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(pending).resolves.toEqual(done);
  });

  it('falls back to polling when no event arrives', async () => {
    const fetchStatus = vi
      .fn<JobWaitDeps['fetchStatus']>()
      .mockResolvedValueOnce(running)
      .mockResolvedValueOnce(failed);
    const pending = waitForJob(deps({ fetchStatus }), 'j1');
    await vi.advanceTimersByTimeAsync(2_500);
    await expect(pending).resolves.toEqual(failed);
    expect(fetchStatus).toHaveBeenCalledTimes(2);
  });

  it('keeps polling through a transient fetch error', async () => {
    const fetchStatus = vi
      .fn<JobWaitDeps['fetchStatus']>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(done);
    const pending = waitForJob(deps({ fetchStatus }), 'j1');
    await vi.advanceTimersByTimeAsync(2_500);
    await expect(pending).resolves.toEqual(done);
  });

  it('rejects when the time budget runs out', async () => {
    const pending = waitForJob(deps({ timeoutMs: 3_000 }), 'j1');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(3_500);
    await assertion;
  });

  it('rejects when aborted and stops polling', async () => {
    const controller = new AbortController();
    const fetchStatus = vi.fn(async () => running);
    const pending = waitForJob(deps({ fetchStatus }), 'j1', controller.signal);
    const assertion = expect(pending).rejects.toBeInstanceOf(JobWaitError);
    await vi.advanceTimersByTimeAsync(1_100);
    controller.abort();
    await assertion;
    const calls = fetchStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetchStatus.mock.calls.length).toBe(calls);
  });
});
