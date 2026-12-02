import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { QUEUE_NAMES, type JobPayload, type QueueName } from '@noticelens/shared';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { MetricsService, type QueueDepth } from '../metrics/metrics.service';
import { ENV, LOGGER, REDIS } from '../tokens';
import { defaultJobOptions } from './queue-options';

const DEPTH_TIMEOUT_MS = 2_000;
const DEPTH_STATES = ['waiting', 'active', 'delayed', 'failed'] as const;

@Injectable()
export class QueueRegistry implements OnApplicationShutdown {
  private readonly queues: ReadonlyMap<QueueName, Queue>;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(MetricsService) metrics: MetricsService,
    @Inject(LOGGER) logger: Logger,
  ) {
    this.queues = new Map(
      QUEUE_NAMES.map((name) => {
        const queue = new Queue(name, {
          connection: redis,
          prefix: env.QUEUE_PREFIX,
          defaultJobOptions: defaultJobOptions(name),
        });
        queue.on('error', (err) => logger.error({ err, queue: name }, 'queue error'));
        return [name, queue] as const;
      }),
    );
    metrics.setQueueDepthSource(() => this.depth());
  }

  queue(name: QueueName): Queue {
    const queue = this.queues.get(name);
    if (!queue) throw new Error(`unknown queue ${name}`);
    return queue;
  }

  enqueue<P extends JobPayload>(queue: QueueName, jobName: string, payload: P) {
    return this.queue(queue).add(jobName, payload, { jobId: payload.jobKey });
  }

  async depth(): Promise<QueueDepth> {
    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('queue depth timed out')), DEPTH_TIMEOUT_MS).unref();
    });
    return Promise.race([this.readDepth(), timeout]);
  }

  private async readDepth(): Promise<QueueDepth> {
    const entries = await Promise.all(
      [...this.queues].map(async ([name, queue]) => {
        const counts = await queue.getJobCounts(...DEPTH_STATES);
        return [name, counts] as const;
      }),
    );
    return Object.fromEntries(entries);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([...this.queues.values()].map((queue) => queue.close()));
    await this.redis.quit().catch(() => undefined);
    this.redis.disconnect();
  }
}
