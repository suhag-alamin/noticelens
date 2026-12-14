import type { JobStatusDto } from '@noticelens/shared';

export const JOB_POLL_INTERVAL_MS = 2_000;
export const JOB_WAIT_TIMEOUT_MS = 90_000;

export interface JobWaitDeps {
  fetchStatus: (jobId: string) => Promise<JobStatusDto>;
  subscribe: (onEvent: (job: JobStatusDto) => void) => () => void;
  intervalMs?: number;
  timeoutMs?: number;
}

export class JobWaitError extends Error {
  constructor(
    readonly code: 'TIMEOUT' | 'ABORTED',
    message: string,
  ) {
    super(message);
    this.name = 'JobWaitError';
  }
}

function isTerminal(job: JobStatusDto): boolean {
  return job.status === 'completed' || job.status === 'failed';
}

export function waitForJob(
  deps: JobWaitDeps,
  jobId: string,
  signal?: AbortSignal,
): Promise<JobStatusDto> {
  const intervalMs = deps.intervalMs ?? JOB_POLL_INTERVAL_MS;
  const timeoutMs = deps.timeoutMs ?? JOB_WAIT_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    let isSettled = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: () => void = () => undefined;

    const finish = (action: () => void) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(pollTimer);
      clearTimeout(deadline);
      unsubscribe();
      signal?.removeEventListener('abort', onAbort);
      action();
    };
    const onAbort = () => finish(() => reject(new JobWaitError('ABORTED', 'Cancelled.')));
    const deadline = setTimeout(
      () => finish(() => reject(new JobWaitError('TIMEOUT', 'The job took too long.'))),
      timeoutMs,
    );

    const poll = async () => {
      if (isSettled) return;
      try {
        const job = await deps.fetchStatus(jobId);
        if (isTerminal(job)) return finish(() => resolve(job));
      } catch {
        // a transient error is retried on the next tick
      }
      if (!isSettled) pollTimer = setTimeout(() => void poll(), intervalMs);
    };

    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    unsubscribe = deps.subscribe((job) => {
      if (job.jobId === jobId && isTerminal(job)) finish(() => resolve(job));
    });
    pollTimer = setTimeout(() => void poll(), intervalMs);
  });
}
