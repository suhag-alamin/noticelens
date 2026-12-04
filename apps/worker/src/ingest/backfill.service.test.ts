import type { FetchWindowPayload } from '@noticelens/shared';
import { describe, expect, it, vi } from 'vitest';
import { runBackfill } from './backfill.service.js';
import type { FetchWindowResult } from './fetch-window.service.js';

const counters = { fetched: 1, createdNew: 1, versioned: 0, unchanged: 0, failed: 0 };
const ok: FetchWindowResult = { status: 'succeeded', runId: 'r', error: null, ...counters };
const locked: FetchWindowResult = { status: 'skipped', reason: 'locked' };

const payload = {
  jobKey: 'ingest.backfill.20261129.20261201',
  from: '2026-11-29',
  to: '2026-12-01',
};

function setup(results: FetchWindowResult[]) {
  const calls: FetchWindowPayload[] = [];
  const queue = [...results];
  const sleeps: number[] = [];
  const deps = {
    fetchWindow: {
      run: vi.fn(async (request: FetchWindowPayload) => {
        calls.push(request);
        return queue.shift() ?? ok;
      }),
    },
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
    lockPollMs: 100,
    maxLockWaitMs: 350,
  };
  return { deps, calls, sleeps };
}

describe('runBackfill', () => {
  it('runs one backfill window per day in order', async () => {
    const { deps, calls } = setup([]);

    const summary = await runBackfill(deps, payload);

    expect(summary).toEqual({ days: 3, failedRuns: 0 });
    expect(calls.map((call) => call.windowFrom)).toEqual([
      '2026-11-29T00:00:00.000Z',
      '2026-11-30T00:00:00.000Z',
      '2026-12-01T00:00:00.000Z',
    ]);
    expect(calls[0]).toMatchObject({ kind: 'backfill', windowTo: '2026-11-29T23:59:59.999Z' });
    expect(new Set(calls.map((call) => call.jobKey)).size).toBe(3);
  });

  it('waits for the ingest lock and retries the same day', async () => {
    const { deps, calls, sleeps } = setup([locked, locked, ok]);

    await runBackfill(deps, { ...payload, to: '2026-11-29' });

    expect(calls).toHaveLength(3);
    expect(calls.every((call) => call.windowFrom === '2026-11-29T00:00:00.000Z')).toBe(true);
    expect(sleeps).toEqual([100, 100]);
  });

  it('gives up with an error when the lock stays busy', async () => {
    const { deps } = setup([locked, locked, locked, locked, locked, locked]);

    await expect(runBackfill(deps, { ...payload, to: '2026-11-29' })).rejects.toThrow(/lock/i);
  });

  it('continues after a failed day and reports it', async () => {
    const failed: FetchWindowResult = {
      status: 'failed',
      runId: 'r2',
      error: 'TED down',
      ...counters,
    };
    const { deps, calls } = setup([ok, failed, ok]);

    const summary = await runBackfill(deps, payload);

    expect(calls).toHaveLength(3);
    expect(summary).toEqual({ days: 3, failedRuns: 1 });
  });

  it('fails when the source is missing or disabled', async () => {
    const { deps } = setup([{ status: 'skipped', reason: 'source-unavailable' }]);

    await expect(runBackfill(deps, payload)).rejects.toThrow(/source/i);
  });
});
