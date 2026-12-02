import { defaultJobOptions, stripeEventJobKey } from '@noticelens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

export const BILLING_JOB_NAME = 'billing.process-event';

export class BillingQueueProducer {
  private readonly connection: Redis;
  private readonly queue: Queue;

  constructor(redisUrl: string, queuePrefix: string, logger: Logger) {
    this.connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.connection.on('error', (err) => logger.warn({ err }, 'billing queue redis error'));
    this.queue = new Queue('billing', {
      connection: this.connection,
      prefix: queuePrefix,
      defaultJobOptions: defaultJobOptions('billing'),
    });
  }

  async enqueue(eventId: string): Promise<void> {
    const jobKey = stripeEventJobKey(eventId);
    await this.queue.add(BILLING_JOB_NAME, { jobKey, eventId }, { jobId: jobKey });
  }

  async close(): Promise<void> {
    await this.queue.close();
    this.connection.disconnect();
  }
}
