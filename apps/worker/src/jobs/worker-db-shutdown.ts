import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { WorkerClient } from '@tenderlens/db';
import { WORKER_DB } from '../tokens';

@Injectable()
export class WorkerDbShutdown implements OnApplicationShutdown {
  constructor(@Inject(WORKER_DB) private readonly db: WorkerClient) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.close();
  }
}
