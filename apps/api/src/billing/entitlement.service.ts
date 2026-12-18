import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type TenantClient } from '@noticelens/db';
import {
  ENTITLEMENT_CACHE_TTL_SECONDS,
  type EntitlementMetric,
  type PlanLimits,
  entitlementCacheKey,
  limitFor,
  periodStartFor,
  planLimitsSchema,
} from '@noticelens/shared';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { loadPlanLimits } from './plan-limits';
import { ENV, LOGGER, REDIS, TENANT_CLIENT } from '../tokens';

export type PlanFeature = 'pipeline';

export interface EntitlementScope {
  workspaceId: string;
  userId: string;
}

@Injectable()
export class EntitlementService {
  constructor(
    @Inject(TENANT_CLIENT) private readonly tenant: TenantClient,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  async check(scope: EntitlementScope, metric: EntitlementMetric): Promise<void> {
    const limits = await this.limitsFor(scope);
    const limit = limitFor(limits, metric);
    if (limit !== null && limit <= 0) throw this.limitReached(metric, limit);

    const periodStart = periodStartFor(metric, new Date());
    const cap = limit === null ? Prisma.empty : Prisma.sql`where usage_counters.count < ${limit}`;
    const rows = await this.tenant.withWorkspace(scope, (tx) =>
      tx.$queryRaw<{ count: number }[]>(Prisma.sql`
        insert into usage_counters (workspace_id, metric, period_start, count)
        values (${scope.workspaceId}::uuid, ${metric}, ${periodStart}::date, 1)
        on conflict (workspace_id, metric, period_start)
        do update set count = usage_counters.count + 1 ${cap}
        returning count`),
    );
    if (rows.length === 0 && limit !== null) throw this.limitReached(metric, limit);
  }

  async requireFeature(scope: EntitlementScope, feature: PlanFeature): Promise<void> {
    const limits = await this.limitsFor(scope);
    if (limits[feature]) return;
    throw new ApiError('PLAN_LIMIT_REACHED', 'Your plan does not include this feature.', {
      feature,
      upgradeUrl: `${this.env.APP_URL}/app/settings/billing`,
    });
  }

  private limitReached(metric: EntitlementMetric, limit: number): ApiError {
    return new ApiError('PLAN_LIMIT_REACHED', 'Your plan limit has been reached.', {
      metric,
      limit,
      upgradeUrl: `${this.env.APP_URL}/app/settings/billing`,
    });
  }

  private async limitsFor(scope: EntitlementScope): Promise<PlanLimits> {
    const key = entitlementCacheKey(this.env.QUEUE_PREFIX, scope.workspaceId);
    const cached = await this.readCache(key);
    if (cached) return cached;

    const limits = await this.tenant.withWorkspace(scope, (tx) =>
      loadPlanLimits(tx, scope.workspaceId),
    );
    await this.writeCache(key, limits);
    return limits;
  }

  private async readCache(key: string): Promise<PlanLimits | null> {
    try {
      const raw = await this.redis.get(key);
      if (!raw) return null;
      const parsed = planLimitsSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (err) {
      this.logger.warn({ err }, 'entitlement cache read failed');
      return null;
    }
  }

  private async writeCache(key: string, limits: PlanLimits): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(limits), 'EX', ENTITLEMENT_CACHE_TTL_SECONDS);
    } catch (err) {
      this.logger.warn({ err }, 'entitlement cache write failed');
    }
  }
}
