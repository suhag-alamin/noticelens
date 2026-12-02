import { Module, type OnApplicationShutdown, Inject } from '@nestjs/common';
import type { Logger } from 'pino';
import { AuthModule } from '../auth/auth.module';
import type { Env } from '../config/env';
import { BILLING_QUEUE, ENV, LOGGER, STRIPE_GATEWAY } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { WorkspaceGuard } from '../workspaces/workspace.guard';
import { WorkspaceContextInterceptor } from '../workspaces/workspace-scope';
import { BillingController } from './billing.controller';
import { BillingQueueProducer } from './billing-queue.producer';
import { BillingService } from './billing.service';
import { EntitlementService } from './entitlement.service';
import { EntitlementGuard } from './requires-entitlement';
import { RealStripeGateway, type StripeGateway } from './stripe-gateway';
import { StripeWebhookController } from './stripe-webhook.controller';
import { StripeWebhookService } from './stripe-webhook.service';

@Module({
  imports: [AuthModule],
  controllers: [BillingController, StripeWebhookController],
  providers: [
    {
      provide: STRIPE_GATEWAY,
      inject: [ENV],
      useFactory: (env: Env): StripeGateway | null =>
        env.STRIPE_SECRET_KEY ? new RealStripeGateway(env.STRIPE_SECRET_KEY) : null,
    },
    {
      provide: BILLING_QUEUE,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger) =>
        new BillingQueueProducer(env.REDIS_URL, env.QUEUE_PREFIX, logger),
    },
    TenantPrismaService,
    BillingService,
    StripeWebhookService,
    EntitlementService,
    EntitlementGuard,
    WorkspaceGuard,
    WorkspaceContextInterceptor,
  ],
  exports: [EntitlementService, EntitlementGuard],
})
export class BillingModule implements OnApplicationShutdown {
  constructor(@Inject(BILLING_QUEUE) private readonly queue: BillingQueueProducer) {}

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
