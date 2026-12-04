import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Logger } from 'pino';
import { AuthModule } from '../auth/auth.module';
import type { Env } from '../config/env';
import { ENV, INGEST_QUEUE, LOGGER } from '../tokens';
import { IngestAdminController } from './ingest-admin.controller';
import { IngestAdminService } from './ingest-admin.service';
import { IngestQueueProducer } from './ingest-queue.producer';

@Module({
  imports: [AuthModule],
  controllers: [IngestAdminController],
  providers: [
    {
      provide: INGEST_QUEUE,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger) =>
        new IngestQueueProducer(env.REDIS_URL, env.QUEUE_PREFIX, logger),
    },
    IngestAdminService,
  ],
})
export class IngestAdminModule implements OnApplicationShutdown {
  constructor(@Inject(INGEST_QUEUE) private readonly queue: IngestQueueProducer) {}

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
