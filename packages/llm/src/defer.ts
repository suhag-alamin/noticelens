import type { QuotaDeferred } from './errors';

export interface DeferrableJob {
  moveToDelayed(timestamp: number, token?: string): Promise<void>;
}

export async function deferJob(
  job: DeferrableJob,
  token: string | undefined,
  deferral: QuotaDeferred,
  delayedError: new () => Error,
  now: number = Date.now(),
): Promise<never> {
  await job.moveToDelayed(now + deferral.retryAfterMs, token);
  throw new delayedError();
}
