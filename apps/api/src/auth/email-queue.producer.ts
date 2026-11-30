import { createHash } from 'node:crypto';
import { type EmailJob, defaultJobOptions } from '@tenderlens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

const JOB_NAME = 'email.send';
const KEY_DIGEST_LENGTH = 16;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type EmailRequest = DistributiveOmit<EmailJob, 'jobKey'> & {
  keySeed: string;
  keyPrefix: string;
};

export function emailJobKey(prefix: string, userId: string, seed: string): string {
  const digest = createHash('sha256').update(seed).digest('hex').slice(0, KEY_DIGEST_LENGTH);
  return `${prefix}-${userId}-${digest}`;
}

export class EmailQueueProducer {
  private readonly connection: Redis;
  private readonly queue: Queue;

  constructor(
    redisUrl: string,
    queuePrefix: string,
    private readonly logger: Logger,
  ) {
    this.connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.connection.on('error', (err) => logger.warn({ err }, 'email queue redis error'));
    this.queue = new Queue('email', {
      connection: this.connection,
      prefix: queuePrefix,
      defaultJobOptions: defaultJobOptions('email'),
    });
  }

  enqueue(userId: string, request: EmailRequest): void {
    const { keySeed, keyPrefix, ...rest } = request;
    const job: EmailJob = { ...rest, jobKey: emailJobKey(keyPrefix, userId, keySeed) };
    this.queue.add(JOB_NAME, job, { jobId: job.jobKey }).catch((err: unknown) => {
      this.logger.error({ err, template: job.template }, 'email could not be queued');
    });
  }

  async close(): Promise<void> {
    await this.queue.close();
    this.connection.disconnect();
  }
}
