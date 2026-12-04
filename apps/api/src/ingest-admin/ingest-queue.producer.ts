import {
  INGEST_JOB_BACKFILL,
  INGEST_JOB_RETRY_FAILURE,
  backfillJobKey,
  defaultJobOptions,
  retryFailureJobKey,
  type BackfillRequest,
} from '@noticelens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';

export class IngestQueueProducer {
  private readonly connection: Redis;
  private readonly queue: Queue;

  constructor(redisUrl: string, queuePrefix: string, logger: Logger) {
    this.connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.connection.on('error', (err) => logger.warn({ err }, 'ingest queue redis error'));
    this.queue = new Queue('ingest', {
      connection: this.connection,
      prefix: queuePrefix,
      defaultJobOptions: defaultJobOptions('ingest'),
    });
  }

  async enqueueRetry(failureId: string, attempts: number): Promise<void> {
    const jobKey = retryFailureJobKey(failureId, attempts);
    await this.queue.add(INGEST_JOB_RETRY_FAILURE, { jobKey, failureId }, { jobId: jobKey });
  }

  async enqueueBackfill(range: BackfillRequest): Promise<string> {
    const jobKey = backfillJobKey(range);
    await this.queue.add(INGEST_JOB_BACKFILL, { jobKey, ...range }, { jobId: jobKey });
    return jobKey;
  }

  async close(): Promise<void> {
    await this.queue.close();
    this.connection.disconnect();
  }
}
