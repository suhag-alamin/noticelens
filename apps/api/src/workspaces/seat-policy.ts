import { Inject, Injectable } from '@nestjs/common';
import type { TenantTx } from '@tenderlens/db';
import { loadPlanLimits } from '../billing/plan-limits';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { ENV } from '../tokens';

@Injectable()
export class SeatPolicy {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async assertCanAdd(
    tx: TenantTx,
    workspaceId: string,
    options: { replacingInviteEmail?: string } = {},
  ): Promise<void> {
    await tx.$queryRaw`select 1 from subscriptions where workspace_id = ${workspaceId}::uuid for update`;
    const limits = await loadPlanLimits(tx, workspaceId);
    const members = await tx.membership.count({ where: { workspaceId } });
    const pendingInvites = await tx.invite.count({
      where: {
        workspaceId,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
        ...(options.replacingInviteEmail ? { NOT: { email: options.replacingInviteEmail } } : {}),
      },
    });
    if (members + pendingInvites < limits.seats) return;
    throw new ApiError('PLAN_LIMIT_REACHED', 'Your plan has no free seats.', {
      metric: 'seats',
      limit: limits.seats,
      upgradeUrl: `${this.env.APP_URL}/app/settings/billing`,
    });
  }
}
