import { z } from 'zod';

export const QUEUE_NAMES = [
  'ingest',
  'enrich',
  'profile',
  'embed',
  'match',
  'llm-judge',
  'tender-ai',
  'alerts',
  'billing',
  'eval',
  'email',
] as const;

export type QueueName = (typeof QUEUE_NAMES)[number];

export interface QueueConfig {
  concurrency: number;
  attempts: number;
  backoffDelayMs: number;
}

export const QUEUE_CONFIG: Readonly<Record<QueueName, QueueConfig>> = {
  ingest: { concurrency: 2, attempts: 5, backoffDelayMs: 2_000 },
  enrich: { concurrency: 2, attempts: 5, backoffDelayMs: 2_000 },
  profile: { concurrency: 2, attempts: 3, backoffDelayMs: 2_000 },
  embed: { concurrency: 1, attempts: 3, backoffDelayMs: 2_000 },
  match: { concurrency: 4, attempts: 3, backoffDelayMs: 2_000 },
  'llm-judge': { concurrency: 2, attempts: 5, backoffDelayMs: 2_000 },
  'tender-ai': { concurrency: 2, attempts: 5, backoffDelayMs: 2_000 },
  alerts: { concurrency: 2, attempts: 5, backoffDelayMs: 2_000 },
  billing: { concurrency: 1, attempts: 10, backoffDelayMs: 5_000 },
  eval: { concurrency: 1, attempts: 1, backoffDelayMs: 0 },
  email: { concurrency: 4, attempts: 5, backoffDelayMs: 3_000 },
};

export const jobKeySchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_.\-/@+=]+$/, 'jobKey may only use letters, digits and _ . - / @ + =')
  .refine((key) => !/^\d+$/.test(key), 'jobKey must not be purely numeric');

export const jobPayloadSchema = z.object({ jobKey: jobKeySchema });
export type JobPayload = z.infer<typeof jobPayloadSchema>;

const KEEP_COMPLETED = { age: 60 * 60, count: 1_000 } as const;
const KEEP_FAILED = { age: 7 * 24 * 60 * 60 } as const;
const KEEP_FAILED_EMAIL = { age: 24 * 60 * 60 } as const;

export interface DefaultJobOptions {
  attempts: number;
  backoff?: { type: 'exponential'; delay: number };
  removeOnComplete: { age: number; count: number };
  removeOnFail: { age: number };
}

export function defaultJobOptions(name: QueueName): DefaultJobOptions {
  const { attempts, backoffDelayMs } = QUEUE_CONFIG[name];
  return {
    attempts,
    ...(attempts > 1 ? { backoff: { type: 'exponential' as const, delay: backoffDelayMs } } : {}),
    removeOnComplete: { ...KEEP_COMPLETED },
    removeOnFail: { ...(name === 'email' ? KEEP_FAILED_EMAIL : KEEP_FAILED) },
  };
}
