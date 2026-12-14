import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { QUEUE_CONFIG, type QueueName } from '@noticelens/shared';
import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ENV, LOGGER, REDIS } from '../tokens';
import { JobHandler } from './job-handler';

@Injectable()
export class WorkerHost implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private workers: Worker[] = [];
  private drainTimedOut = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(DiscoveryService) private readonly discovery: DiscoveryService,
  ) {}

  get didDrainTimeOut(): boolean {
    return this.drainTimedOut;
  }

  async onApplicationBootstrap(): Promise<void> {
    const byQueue = this.groupHandlers();
    this.workers = [...byQueue].map(([queue, handlers]) => this.createWorker(queue, handlers));
    await Promise.all(this.workers.map((worker) => worker.waitUntilReady()));
    this.logger.info({ queues: [...byQueue.keys()] }, 'worker ready');
  }

  async beforeApplicationShutdown(): Promise<void> {
    if (this.workers.length === 0) return;
    this.logger.info({ timeoutMs: this.env.WORKER_DRAIN_TIMEOUT_MS }, 'draining workers');

    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), this.env.WORKER_DRAIN_TIMEOUT_MS);
    });
    try {
      const idle = Promise.all(this.workers.map((worker) => worker.pause())).then(
        () => 'drained' as const,
      );
      const outcome = await Promise.race([idle, timeout]);
      if (outcome === 'timeout') {
        this.drainTimedOut = true;
        this.logger.error('drain timeout reached, forcing workers closed');
        return;
      }
      this.logger.info('workers drained');
    } finally {
      clearTimeout(timer);
      await Promise.all(this.workers.map((worker) => worker.close(this.drainTimedOut)));
    }
  }

  private groupHandlers(): Map<QueueName, Map<string, JobHandler>> {
    const grouped = new Map<QueueName, Map<string, JobHandler>>();
    for (const { instance } of this.discovery.getProviders()) {
      if (!(instance instanceof JobHandler)) continue;
      const handlers = grouped.get(instance.queue) ?? new Map<string, JobHandler>();
      handlers.set(instance.name, instance);
      grouped.set(instance.queue, handlers);
    }
    return grouped;
  }

  private createWorker(queue: QueueName, handlers: Map<string, JobHandler>): Worker {
    const worker = new Worker(
      queue,
      async (job, token) => {
        const handler = handlers.get(job.name);
        if (!handler) throw new UnrecoverableError(`no handler registered for ${job.name}`);
        return handler.run(job, token);
      },
      {
        connection: this.redis,
        prefix: this.env.QUEUE_PREFIX,
        concurrency: QUEUE_CONFIG[queue].concurrency,
      },
    );
    worker.on('error', (err) => this.logger.error({ err, queue }, 'worker error'));
    return worker;
  }
}
