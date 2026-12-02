import type { TenantTx } from '@tenderlens/db';
import { type PlanLimits, planLimitsSchema } from '@tenderlens/shared';
import { ApiError } from '../errors/api-error';

export async function loadPlanLimits(tx: TenantTx, workspaceId: string): Promise<PlanLimits> {
  const subscription = await tx.subscription.findUnique({
    where: { workspaceId },
    select: { plan: { select: { limits: true } } },
  });
  if (!subscription) throw new ApiError('INTERNAL', 'Workspace has no subscription.');
  return planLimitsSchema.parse(subscription.plan.limits);
}
