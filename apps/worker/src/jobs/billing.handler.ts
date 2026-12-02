import { Inject, Injectable } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import { AUDIT_ACTIONS, billingEventJobSchema, entitlementCacheKey } from '@noticelens/shared';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { Env } from '../config/env';
import { ENV, LOGGER, REDIS, SUBSCRIPTION_SOURCE, WORKER_DB } from '../tokens';
import { type SubStatus, extractRef, mapStatus } from './billing-event';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';
import type { SubscriptionSnapshot, SubscriptionSource } from './stripe-subscription-source';

export const BILLING_JOB_NAME = 'billing.process-event';

const SYSTEM_ACTOR = 'system:billing';
const FREE_PLAN = 'free';
const MAX_ERROR_LENGTH = 1000;

const storedEventSchema = z.object({
  type: z.string(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

const uuidSchema = z.uuid();

@Injectable()
export class BillingProcessEventHandler extends JobHandler<typeof billingEventJobSchema> {
  readonly queue = 'billing' as const;
  readonly name = BILLING_JOB_NAME;
  protected readonly schema = billingEventJobSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(WORKER_DB) private readonly db: WorkerClient,
    @Inject(SUBSCRIPTION_SOURCE) private readonly source: SubscriptionSource,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    super(runtime);
  }

  protected async execute(payload: z.infer<typeof billingEventJobSchema>): Promise<void> {
    try {
      await this.process(payload.eventId);
    } catch (error) {
      await this.recordError(payload.eventId, error);
      throw error;
    }
  }

  private async process(eventId: string): Promise<void> {
    const row = await this.db.db.stripeEvent.findUnique({ where: { eventId } });
    if (!row) throw new Error(`stripe event ${eventId} is not stored`);
    if (row.processedAt) return;

    const event = storedEventSchema.safeParse(row.payload);
    if (!event.success) return this.finish(eventId, 'stored payload is malformed');

    const ref = extractRef(event.data.type, event.data.data.object);
    if (!ref?.subscriptionId) return this.finish(eventId);

    const snapshot = await this.source.retrieve(ref.subscriptionId);
    const workspaceId = await this.resolveWorkspace(
      ref.workspaceId ?? snapshot.workspaceId,
      snapshot.customerId ?? ref.customerId,
    );
    const status = mapStatus(snapshot.status);
    if (!workspaceId) return this.finish(eventId, 'workspace could not be resolved');
    if (!status) return this.finish(eventId);

    const planCode = status === 'canceled' ? FREE_PLAN : await this.planForPrice(snapshot.priceId);
    const applied = await this.apply(eventId, workspaceId, snapshot, status, planCode);
    if (applied) await this.invalidateCache(workspaceId);
  }

  private async apply(
    eventId: string,
    workspaceId: string,
    snapshot: SubscriptionSnapshot,
    status: SubStatus,
    planCode: string,
  ): Promise<boolean> {
    const isCanceled = status === 'canceled';
    return this.db.withWorkspace({ workspaceId, userId: SYSTEM_ACTOR }, async (tx) => {
      const markProcessed = (error?: string) =>
        tx.stripeEvent.update({
          where: { eventId },
          data: { processedAt: new Date(), error: error ?? null },
        });

      const current = await tx.subscription.findUnique({ where: { workspaceId } });
      if (!current) {
        await markProcessed('workspace has no subscription');
        return false;
      }
      const customerId = snapshot.customerId;
      if (!customerId || current.stripeCustomerId !== customerId) {
        await markProcessed('customer does not match the workspace');
        return false;
      }
      if (current.stripeSubscriptionId && current.stripeSubscriptionId !== snapshot.id) {
        await markProcessed('ignored a subscription that is no longer current');
        return false;
      }

      await tx.subscription.update({
        where: { workspaceId },
        data: {
          planCode,
          status,
          stripeSubscriptionId: isCanceled ? null : snapshot.id,
          currentPeriodEnd: snapshot.currentPeriodEnd,
          cancelAtPeriodEnd: isCanceled ? false : snapshot.cancelAtPeriodEnd,
          updatedAt: new Date(),
        },
      });
      if (current.planCode !== planCode) {
        await tx.auditEvent.create({
          data: {
            workspaceId,
            action: AUDIT_ACTIONS.billingPlanChanged,
            targetType: 'workspace',
            targetId: workspaceId,
            metadata: { from: current.planCode, to: planCode, status },
          },
        });
      }
      await markProcessed();
      return true;
    });
  }

  private async resolveWorkspace(hint: string | null, customerId: string | null) {
    if (hint && uuidSchema.safeParse(hint).success) return hint;
    if (!customerId) return null;
    const found = await this.db.db.subscription.findUnique({
      where: { stripeCustomerId: customerId },
      select: { workspaceId: true },
    });
    return found?.workspaceId ?? null;
  }

  private async planForPrice(priceId: string | null): Promise<string> {
    const plan = priceId
      ? await this.db.db.plan.findFirst({
          where: { stripePriceId: priceId },
          select: { code: true },
        })
      : null;
    if (!plan) throw new Error(`no plan is configured for price ${priceId ?? '(none)'}`);
    return plan.code;
  }

  private async finish(eventId: string, note?: string): Promise<void> {
    await this.db.db.stripeEvent.update({
      where: { eventId },
      data: { processedAt: new Date(), error: note ?? null },
    });
  }

  private async recordError(eventId: string, error: unknown): Promise<void> {
    const message = (error instanceof Error ? error.message : String(error)).slice(
      0,
      MAX_ERROR_LENGTH,
    );
    try {
      await this.db.db.stripeEvent.update({ where: { eventId }, data: { error: message } });
    } catch (err) {
      this.logger.warn({ err, eventId }, 'could not record billing event error');
    }
  }

  private async invalidateCache(workspaceId: string): Promise<void> {
    try {
      await this.redis.del(entitlementCacheKey(this.env.QUEUE_PREFIX, workspaceId));
    } catch (err) {
      this.logger.warn({ err, workspaceId }, 'entitlement cache invalidation failed');
    }
  }
}
