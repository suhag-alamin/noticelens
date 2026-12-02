import { Inject, Injectable } from '@nestjs/common';
import type { TenantTx } from '@tenderlens/db';
import {
  AUDIT_ACTIONS,
  type BillingSummaryDto,
  ENTITLEMENT_METRICS,
  type EntitlementMetric,
  type PaidPlanCode,
  type PlanCode,
  type RedirectDto,
  type UsageEntryDto,
  limitFor,
  periodStartFor,
  planLimitsSchema,
} from '@tenderlens/shared';
import type { AuditService } from '../auth/audit.service';
import type { CurrentUserData } from '../auth/auth.types';
import { requireWorkspaceContext } from '../common/workspace-context';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { AUDIT_SERVICE, ENV, STRIPE_GATEWAY } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import type { StripeGateway } from './stripe-gateway';

const USAGE_METRICS: readonly EntitlementMetric[] = ENTITLEMENT_METRICS.filter(
  (metric) => metric !== 'alerts',
);
const MS_PER_MINUTE = 60_000;

function dateOnly(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

@Injectable()
export class BillingService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(STRIPE_GATEWAY) private readonly gateway: StripeGateway | null,
    @Inject(AUDIT_SERVICE) private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  getSummary(): Promise<BillingSummaryDto> {
    const { workspaceId } = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const subscription = await tx.subscription.findUnique({
        where: { workspaceId },
        include: { plan: true },
      });
      if (!subscription) throw new ApiError('INTERNAL', 'Workspace has no subscription.');
      const limits = planLimitsSchema.parse(subscription.plan.limits);
      const seatsUsed = await tx.membership.count({ where: { workspaceId } });
      const usage = await this.loadUsage(tx, workspaceId, limits);
      return {
        plan: subscription.planCode as PlanCode,
        planName: subscription.plan.name,
        priceCents: subscription.plan.priceCents,
        status: subscription.status,
        currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        hasCustomer: subscription.stripeCustomerId !== null,
        seats: { used: seatsUsed, limit: limits.seats },
        usage,
      };
    });
  }

  async startCheckout(user: CurrentUserData, planCode: PaidPlanCode): Promise<RedirectDto> {
    const gateway = this.requireGateway();
    const context = requireWorkspaceContext();

    const state = await this.tenantPrisma.run(async (tx) => {
      const subscription = await tx.subscription.findUnique({
        where: { workspaceId: context.workspaceId },
        select: { stripeCustomerId: true, stripeSubscriptionId: true },
      });
      const plan = await tx.plan.findUnique({
        where: { code: planCode },
        select: { stripePriceId: true },
      });
      const workspace = await tx.workspace.findUnique({
        where: { id: context.workspaceId },
        select: { name: true },
      });
      return { subscription, priceId: plan?.stripePriceId ?? null, name: workspace?.name ?? '' };
    });

    if (!state.subscription) throw new ApiError('INTERNAL', 'Workspace has no subscription.');
    if (state.subscription.stripeSubscriptionId) {
      throw new ApiError(
        'CONFLICT_STALE',
        'This workspace already has a subscription. Use manage billing to change plans.',
      );
    }
    if (!state.priceId) throw new ApiError('INTERNAL', 'This plan is not available yet.');

    const customerId =
      state.subscription.stripeCustomerId ??
      (await this.createCustomer(gateway, context.workspaceId, state.name, user.email));

    const bucket = Math.floor(Date.now() / MS_PER_MINUTE);
    const session = await gateway.createCheckoutSession(
      {
        customerId,
        priceId: state.priceId,
        workspaceId: context.workspaceId,
        successUrl: `${this.billingUrl()}?checkout=success`,
        cancelUrl: `${this.billingUrl()}?checkout=cancelled`,
      },
      `checkout:${context.workspaceId}:${planCode}:${bucket}`,
    );

    await this.tenantPrisma.run((tx) =>
      this.audit.recordIn(
        tx,
        context,
        AUDIT_ACTIONS.billingCheckoutStarted,
        { type: 'workspace', id: context.workspaceId },
        { plan: planCode },
      ),
    );
    return { url: session.url };
  }

  async openPortal(): Promise<RedirectDto> {
    const gateway = this.requireGateway();
    const { workspaceId } = requireWorkspaceContext();
    const subscription = await this.tenantPrisma.run((tx) =>
      tx.subscription.findUnique({ where: { workspaceId }, select: { stripeCustomerId: true } }),
    );
    if (!subscription?.stripeCustomerId) {
      throw new ApiError('CONFLICT_STALE', 'There is no billing account yet. Upgrade first.');
    }
    return gateway.createPortalSession({
      customerId: subscription.stripeCustomerId,
      returnUrl: this.billingUrl(),
    });
  }

  private async createCustomer(
    gateway: StripeGateway,
    workspaceId: string,
    workspaceName: string,
    email: string,
  ): Promise<string> {
    const customer = await gateway.createCustomer(
      { workspaceId, workspaceName, email },
      `customer:${workspaceId}`,
    );
    await this.tenantPrisma.run((tx) =>
      tx.subscription.update({
        where: { workspaceId },
        data: { stripeCustomerId: customer.id },
      }),
    );
    return customer.id;
  }

  private async loadUsage(
    tx: TenantTx,
    workspaceId: string,
    limits: ReturnType<typeof planLimitsSchema.parse>,
  ): Promise<UsageEntryDto[]> {
    const now = new Date();
    return Promise.all(
      USAGE_METRICS.map(async (metric) => {
        const periodStart = periodStartFor(metric, now);
        const counter = await tx.usageCounter.findUnique({
          where: {
            workspaceId_metric_periodStart: {
              workspaceId,
              metric,
              periodStart: dateOnly(periodStart),
            },
          },
          select: { count: true },
        });
        return { metric, used: counter?.count ?? 0, limit: limitFor(limits, metric), periodStart };
      }),
    );
  }

  private requireGateway(): StripeGateway {
    if (!this.gateway) throw new ApiError('INTERNAL', 'Billing is not configured.');
    return this.gateway;
  }

  private billingUrl(): string {
    return `${this.env.APP_URL}/app/settings/billing`;
  }
}
