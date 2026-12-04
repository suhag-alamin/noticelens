import {
  backfillDays,
  fetchWindowJobKey,
  type BackfillPayload,
  type FetchWindowPayload,
} from '@noticelens/shared';
import type { FetchWindowResult } from './fetch-window.service.js';

export const BACKFILL_LOCK_POLL_MS = 15_000;
export const BACKFILL_MAX_LOCK_WAIT_MS = 10 * 60 * 1000;

export interface BackfillDeps {
  fetchWindow: { run(payload: FetchWindowPayload): Promise<FetchWindowResult> };
  sleep?: (ms: number) => Promise<void>;
  lockPollMs?: number;
  maxLockWaitMs?: number;
}

export interface BackfillSummary {
  days: number;
  failedRuns: number;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function dayRequest(day: string): FetchWindowPayload {
  return {
    jobKey: fetchWindowJobKey({ kind: 'backfill', day }),
    kind: 'backfill',
    windowFrom: `${day}T00:00:00.000Z`,
    windowTo: `${day}T23:59:59.999Z`,
  };
}

export async function runBackfill(
  deps: BackfillDeps,
  payload: BackfillPayload,
): Promise<BackfillSummary> {
  const sleep = deps.sleep ?? defaultSleep;
  const pollMs = deps.lockPollMs ?? BACKFILL_LOCK_POLL_MS;
  const maxWaitMs = deps.maxLockWaitMs ?? BACKFILL_MAX_LOCK_WAIT_MS;
  const days = backfillDays(payload);
  let failedRuns = 0;

  for (const day of days) {
    let waitedMs = 0;
    for (;;) {
      const result = await deps.fetchWindow.run(dayRequest(day));
      if (result.status === 'skipped') {
        if (result.reason === 'source-unavailable')
          throw new Error('the ingest source is missing or disabled');
        if (waitedMs >= maxWaitMs)
          throw new Error(`the ingest lock stayed busy while backfilling ${day}`);
        await sleep(pollMs);
        waitedMs += pollMs;
        continue;
      }
      if (result.status === 'failed') failedRuns += 1;
      break;
    }
  }
  return { days: days.length, failedRuns };
}
