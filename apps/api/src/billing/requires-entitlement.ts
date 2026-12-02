import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { EntitlementMetric } from '@tenderlens/shared';
import { ApiError } from '../errors/api-error';
import type { WorkspaceRequest } from '../workspaces/workspace.guard';
import { EntitlementService } from './entitlement.service';

const ENTITLEMENT_KEY = 'entitlement';

@Injectable()
export class EntitlementGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const metric = this.reflector.get<EntitlementMetric | undefined>(
      ENTITLEMENT_KEY,
      context.getHandler(),
    );
    const workspace = context.switchToHttp().getRequest<WorkspaceRequest>().workspaceContext;
    if (!metric || !workspace) {
      throw new ApiError('INTERNAL', 'Entitlement check needs a workspace scoped route.');
    }
    await this.entitlements.check(
      { workspaceId: workspace.workspaceId, userId: workspace.userId },
      metric,
    );
    return true;
  }
}

export const RequiresEntitlement = (metric: EntitlementMetric) =>
  applyDecorators(SetMetadata(ENTITLEMENT_KEY, metric), UseGuards(EntitlementGuard));
