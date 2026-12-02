import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { TenantClient } from '@tenderlens/db';
import type { MemberRole } from '@tenderlens/shared';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/auth.types';
import type { WorkspaceContext } from '../common/workspace-context';
import { ApiError } from '../errors/api-error';
import { TENANT_CLIENT } from '../tokens';
import { DEFAULT_MIN_ROLE, ROLES_KEY, hasMinRole } from './roles';

export type WorkspaceRequest = AuthenticatedRequest & { workspaceContext?: WorkspaceContext };

const workspaceIdSchema = z.uuid();

function firstHeader(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first ? first.slice(0, 512) : null;
}

@Injectable()
export class WorkspaceGuard implements CanActivate {
  constructor(
    @Inject(TENANT_CLIENT) private readonly tenant: TenantClient,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<WorkspaceRequest>();
    const auth = request.auth;
    if (!auth) throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');

    const params = request.params as Record<string, string | undefined>;
    const parsed = workspaceIdSchema.safeParse(params['workspaceId']);
    if (!parsed.success) throw notFound();
    const workspaceId = parsed.data;

    const role = await this.loadRole(workspaceId, auth.user.id);
    if (!role) throw notFound();

    const minimum =
      this.reflector.getAllAndOverride<MemberRole | undefined>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? DEFAULT_MIN_ROLE;
    if (!hasMinRole(role, minimum)) {
      throw new ApiError('FORBIDDEN', 'You do not have access to this resource.');
    }

    request.workspaceContext = {
      workspaceId,
      userId: auth.user.id,
      role,
      ip: request.ip ?? null,
      userAgent: firstHeader(request.headers['user-agent']),
    };
    return true;
  }

  private loadRole(workspaceId: string, userId: string): Promise<MemberRole | null> {
    return this.tenant.withWorkspace({ workspaceId, userId }, async (tx) => {
      const membership = await tx.membership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { role: true, workspace: { select: { deletedAt: true } } },
      });
      if (!membership || membership.workspace.deletedAt) return null;
      return membership.role;
    });
  }
}

function notFound(): ApiError {
  return new ApiError('NOT_FOUND', 'Workspace not found.');
}
