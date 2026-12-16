import {
  defaultJobOptions,
  type TENDER_JOB_BID_ASSIST,
  type TENDER_JOB_CHECKLIST,
  type TenderAiPayload,
} from '@noticelens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

const IN_FLIGHT_STATES: ReadonlySet<string> = new Set([
  'waiting',
  'delayed',
  'active',
  'prioritized',
  'waiting-children',
]);

export type TenderAiJob = typeof TENDER_JOB_CHECKLIST | typeof TENDER_JOB_BID_ASSIST;

export class TenderAiQueueProducer {
  private readonly connection: Redis;
  private readonly queue: Queue;

  constructor(redisUrl: string, queuePrefix: string, logger: Logger) {
    this.connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.connection.on('error', (err) => logger.warn({ err }, 'tender ai queue redis error'));
    this.queue = new Queue('tender-ai', {
      connection: this.connection,
      prefix: queuePrefix,
      defaultJobOptions: defaultJobOptions('tender-ai'),
    });
  }

  async isInFlight(jobKey: string): Promise<boolean> {
    const job = await this.queue.getJob(jobKey);
    return job !== undefined && IN_FLIGHT_STATES.has(await job.getState());
  }

  async enqueue(name: TenderAiJob, payload: TenderAiPayload): Promise<string> {
    const existing = await this.queue.getJob(payload.jobKey);
    if (existing) {
      if (IN_FLIGHT_STATES.has(await existing.getState())) return payload.jobKey;
      await existing.remove();
    }
    await this.queue.add(name, payload, { jobId: payload.jobKey });
    return payload.jobKey;
  }

  async close(): Promise<void> {
    await this.queue.close();
    this.connection.disconnect();
  }
}
