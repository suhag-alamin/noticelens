import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Logger } from 'pino';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import type { Env } from '../config/env';
import { ENV, LOGGER, QUERY_EMBEDDER, TENDER_AI_QUEUE } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { LazyQueryEmbedder } from './query-embedder';
import { TenderDetailService } from './detail.service';
import { TenderAiQueueProducer } from './tender-ai-queue.producer';
import { TendersController } from './tenders.controller';
import { TendersService } from './tenders.service';

@Module({
  imports: [AuthModule, BillingModule],
  controllers: [TendersController],
  providers: [
    { provide: QUERY_EMBEDDER, useClass: LazyQueryEmbedder },
    {
      provide: TENDER_AI_QUEUE,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger) =>
        new TenderAiQueueProducer(env.REDIS_URL, env.QUEUE_PREFIX, logger),
    },
    TenantPrismaService,
    WorkspaceGuard,
    WorkspaceContextInterceptor,
    TendersService,
    TenderDetailService,
  ],
})
export class TendersModule implements OnApplicationShutdown {
  constructor(@Inject(TENDER_AI_QUEUE) private readonly queue: TenderAiQueueProducer) {}

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
