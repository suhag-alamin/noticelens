import { Inject, Injectable } from '@nestjs/common';
import type { TenantClient, TenantTx } from '@tenderlens/db';
import {
  AUDIT_ACTIONS,
  type CreateWorkspaceInput,
  type UpdateWorkspaceInput,
  type WorkspaceDetailDto,
} from '@tenderlens/shared';
import { personalWorkspaceSlug } from '../auth/signup-bootstrap';
import type { AuditService } from '../auth/audit.service';
import type { CurrentUserData } from '../auth/auth.types';
import { requireWorkspaceContext } from '../common/workspace-context';
import { uuidv7 } from '../common/uuid';
import { ApiError } from '../errors/api-error';
import { AUDIT_SERVICE, TENANT_CLIENT } from '../tokens';
import { TenantPrismaService } from './tenant-prisma.service';
import type { MemberRole } from '@tenderlens/shared';

const FREE_PLAN = 'free';
const MAX_CREATE_ATTEMPTS = 3;

interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

function isSlugCollision(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { code?: unknown; meta?: unknown; message?: unknown };
  return (
    record.code === 'P2002' &&
    `${JSON.stringify(record.meta ?? {})} ${String(record.message ?? '')}`.includes('slug')
  );
}

async function loadDetail(
  tx: TenantTx,
  workspaceId: string,
  role: MemberRole,
): Promise<WorkspaceDetailDto> {
  const workspace = await tx.workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    include: { subscription: { select: { planCode: true } } },
  });
  if (!workspace) throw new ApiError('NOT_FOUND', 'Workspace not found.');
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    country: workspace.country ?? '',
    teamSize: workspace.teamSize,
    plan: (workspace.subscription?.planCode ?? FREE_PLAN) as WorkspaceDetailDto['plan'],
    role,
    createdAt: workspace.createdAt.toISOString(),
  };
}

@Injectable()
export class WorkspacesService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(TENANT_CLIENT) private readonly tenant: TenantClient,
    @Inject(AUDIT_SERVICE) private readonly audit: AuditService,
  ) {}

  async create(
    user: CurrentUserData,
    input: CreateWorkspaceInput,
    meta: RequestMeta,
  ): Promise<WorkspaceDetailDto> {
    for (let attempt = 1; attempt <= MAX_CREATE_ATTEMPTS; attempt += 1) {
      const workspaceId = uuidv7();
      try {
        return await this.tenant.withWorkspace({ workspaceId, userId: user.id }, async (tx) => {
          await tx.workspace.create({
            data: {
              id: workspaceId,
              name: input.name,
              slug: personalWorkspaceSlug(input.name),
              country: input.country,
              teamSize: input.teamSize,
            },
            select: { id: true },
          });
          await tx.membership.create({
            data: { workspaceId, userId: user.id, role: 'owner' },
            select: { userId: true },
          });
          await tx.subscription.create({
            data: { workspaceId, planCode: FREE_PLAN },
            select: { workspaceId: true },
          });
          await this.audit.recordIn(
            tx,
            { workspaceId, userId: user.id, ...meta },
            AUDIT_ACTIONS.workspaceCreated,
            { type: 'workspace', id: workspaceId },
          );
          return loadDetail(tx, workspaceId, 'owner');
        });
      } catch (error) {
        if (isSlugCollision(error) && attempt < MAX_CREATE_ATTEMPTS) continue;
        throw error;
      }
    }
    throw new ApiError('INTERNAL', 'Workspace could not be created.');
  }

  get(): Promise<WorkspaceDetailDto> {
    const { workspaceId, role } = requireWorkspaceContext();
    return this.tenantPrisma.run((tx) => loadDetail(tx, workspaceId, role));
  }

  update(input: UpdateWorkspaceInput): Promise<WorkspaceDetailDto> {
    const context = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const result = await tx.workspace.updateMany({
        where: { id: context.workspaceId, deletedAt: null },
        data: {
          ...(input.name !== undefined && { name: input.name }),
          ...(input.country !== undefined && { country: input.country }),
          ...(input.teamSize !== undefined && { teamSize: input.teamSize }),
        },
      });
      if (result.count === 0) throw new ApiError('FORBIDDEN', 'You cannot update this workspace.');
      await this.audit.recordIn(
        tx,
        context,
        AUDIT_ACTIONS.workspaceUpdated,
        { type: 'workspace', id: context.workspaceId },
        { fields: Object.keys(input).join(',') },
      );
      return loadDetail(tx, context.workspaceId, context.role);
    });
  }

  remove(): Promise<void> {
    const context = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const result = await tx.workspace.updateMany({
        where: { id: context.workspaceId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (result.count === 0) throw new ApiError('FORBIDDEN', 'You cannot delete this workspace.');
      await this.audit.recordIn(tx, context, AUDIT_ACTIONS.workspaceDeleted, {
        type: 'workspace',
        id: context.workspaceId,
      });
    });
  }
}
