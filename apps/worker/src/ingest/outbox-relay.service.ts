import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import type { Logger } from 'pino';
import { QueueRegistry } from '../queue/queue.registry';
import { LOGGER, WORKER_DB } from '../tokens';
import { OutboxRelay } from './outbox.js';

@Injectable()
export class OutboxRelayService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly relay: OutboxRelay;

  constructor(
    @Inject(WORKER_DB) db: WorkerClient,
    @Inject(QueueRegistry) queues: QueueRegistry,
    @Inject(LOGGER) logger: Logger,
  ) {
    this.relay = new OutboxRelay({
      db,
      logger,
      enqueue: (queue, jobName, payload) => queues.enqueue(queue, jobName, payload),
    });
  }

  onApplicationBootstrap(): void {
    this.relay.start();
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.relay.stop();
  }
}
