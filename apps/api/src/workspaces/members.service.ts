import { Inject, Injectable } from '@nestjs/common';
import type { TenantTx } from '@noticelens/db';
import {
  AUDIT_ACTIONS,
  type MemberDto,
  type MemberRole,
  type Page,
  type PageQuery,
} from '@noticelens/shared';
import type { AuditService } from '../auth/audit.service';
import { requireWorkspaceContext } from '../common/workspace-context';
import { ApiError } from '../errors/api-error';
import { AUDIT_SERVICE } from '../tokens';
import { TenantPrismaService } from './tenant-prisma.service';
import { initialsOf } from './user-summary';

const NOT_FOUND_MESSAGE = 'Member not found.';

@Injectable()
export class MembersService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(AUDIT_SERVICE) private readonly audit: AuditService,
  ) {}

  list(query: PageQuery): Promise<Page<MemberDto>> {
    const { workspaceId } = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const rows = await tx.membership.findMany({
        where: { workspaceId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
        take: query.limit + 1,
        ...(query.cursor
          ? { cursor: { workspaceId_userId: { workspaceId, userId: query.cursor } }, skip: 1 }
          : {}),
      });
      const items = rows.slice(0, query.limit).map((row): MemberDto => ({
        id: row.user.id,
        name: row.user.name ?? row.user.email,
        email: row.user.email,
        initials: initialsOf(row.user.name, row.user.email),
        role: row.role,
        status: 'active',
        lastActiveAt: null,
      }));
      const last = items[items.length - 1];
      return { items, nextCursor: rows.length > query.limit && last ? last.id : null };
    });
  }

  changeRole(targetUserId: string, role: MemberRole): Promise<void> {
    const context = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const target = await tx.membership.findUnique({
        where: { workspaceId_userId: { workspaceId: context.workspaceId, userId: targetUserId } },
        select: { role: true },
      });
      if (!target) throw new ApiError('NOT_FOUND', NOT_FOUND_MESSAGE);
      if (target.role === role) return;

      const touchesOwner = target.role === 'owner' || role === 'owner';
      if (touchesOwner && context.role !== 'owner') {
        throw new ApiError('FORBIDDEN', 'Only an owner can change owner roles.');
      }
      if (target.role === 'owner') await this.assertAnotherOwner(tx, context.workspaceId);

      const result = await tx.membership.updateMany({
        where: { workspaceId: context.workspaceId, userId: targetUserId },
        data: { role },
      });
      if (result.count === 0) throw new ApiError('FORBIDDEN', 'You cannot change this role.');
      await this.audit.recordIn(
        tx,
        context,
        AUDIT_ACTIONS.memberRoleChanged,
        { type: 'user', id: targetUserId },
        { from: target.role, to: role },
      );
    });
  }

  remove(targetUserId: string): Promise<void> {
    const context = requireWorkspaceContext();
    const isSelf = targetUserId === context.userId;
    if (!isSelf && context.role !== 'owner' && context.role !== 'admin') {
      throw new ApiError('FORBIDDEN', 'You do not have access to this resource.');
    }
    return this.tenantPrisma.run(async (tx) => {
      const target = await tx.membership.findUnique({
        where: { workspaceId_userId: { workspaceId: context.workspaceId, userId: targetUserId } },
        select: { role: true },
      });
      if (!target) throw new ApiError('NOT_FOUND', NOT_FOUND_MESSAGE);
      if (target.role === 'owner') {
        if (!isSelf) throw new ApiError('FORBIDDEN', 'An owner cannot be removed.');
        await this.assertAnotherOwner(tx, context.workspaceId);
      }

      const result = await tx.membership.deleteMany({
        where: { workspaceId: context.workspaceId, userId: targetUserId },
      });
      if (result.count === 0) throw new ApiError('FORBIDDEN', 'You cannot remove this member.');
      await this.audit.recordIn(
        tx,
        context,
        isSelf ? AUDIT_ACTIONS.memberLeft : AUDIT_ACTIONS.memberRemoved,
        { type: 'user', id: targetUserId },
        { role: target.role },
      );
    });
  }

  private async assertAnotherOwner(tx: TenantTx, workspaceId: string): Promise<void> {
    await tx.$queryRaw`select user_id from memberships where workspace_id = ${workspaceId}::uuid and role = 'owner' for update`;
    const owners = await tx.membership.count({ where: { workspaceId, role: 'owner' } });
    if (owners <= 1) {
      throw new ApiError('CONFLICT_STALE', 'A workspace must keep at least one owner.');
    }
  }
}
