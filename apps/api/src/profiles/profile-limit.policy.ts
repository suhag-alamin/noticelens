import { Inject, Injectable } from '@nestjs/common';
import type { TenantTx } from '@noticelens/db';
import { loadPlanLimits } from '../billing/plan-limits';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { ENV } from '../tokens';

@Injectable()
export class ProfileLimitPolicy {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async assertCanCreate(tx: TenantTx, workspaceId: string): Promise<void> {
    await tx.$queryRaw`select 1 from subscriptions where workspace_id = ${workspaceId}::uuid for update`;
    const limits = await loadPlanLimits(tx, workspaceId);
    const active = await tx.companyProfile.count({ where: { workspaceId, active: true } });
    if (active < limits.profiles) return;
    throw new ApiError('PLAN_LIMIT_REACHED', 'Your plan has no free company profiles.', {
      metric: 'profiles',
      limit: limits.profiles,
      upgradeUrl: `${this.env.APP_URL}/app/settings/billing`,
    });
  }
}
