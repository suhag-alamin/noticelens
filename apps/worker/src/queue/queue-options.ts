import { QUEUE_CONFIG, type QueueName } from '@tenderlens/shared';
import type { JobsOptions } from 'bullmq';

const KEEP_COMPLETED = { age: 60 * 60, count: 1_000 } as const;
const KEEP_FAILED = { age: 7 * 24 * 60 * 60 } as const;

export function defaultJobOptions(name: QueueName): JobsOptions {
  const { attempts, backoffDelayMs } = QUEUE_CONFIG[name];
  return {
    attempts,
    ...(attempts > 1 ? { backoff: { type: 'exponential', delay: backoffDelayMs } } : {}),
    removeOnComplete: { ...KEEP_COMPLETED },
    removeOnFail: { ...KEEP_FAILED },
  };
}
