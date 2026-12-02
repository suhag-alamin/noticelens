import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  type InviteCreateInput,
  type InviteDto,
  type Page,
  type PageQuery,
} from '@tenderlens/shared';
import type { AuditService } from '../auth/audit.service';
import type { EmailQueueProducer } from '../auth/email-queue.producer';
import { requireWorkspaceContext } from '../common/workspace-context';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { AUDIT_SERVICE, EMAIL_QUEUE, ENV } from '../tokens';
import { INVITE_TTL_MS, generateInviteToken, hashInviteToken } from './invite-token';
import { SeatPolicy } from './seat-policy';
import { TenantPrismaService } from './tenant-prisma.service';

interface InviteRow {
  id: string;
  email: string;
  role: InviteDto['role'];
  createdAt: Date;
  expiresAt: Date;
  user: { name: string | null; email: string };
}

function toDto(row: InviteRow): InviteDto {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    invitedByName: row.user.name ?? row.user.email,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

const inviteSelect = {
  id: true,
  email: true,
  role: true,
  createdAt: true,
  expiresAt: true,
  user: { select: { name: true, email: true } },
} as const;

@Injectable()
export class InvitesService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(SeatPolicy) private readonly seats: SeatPolicy,
    @Inject(AUDIT_SERVICE) private readonly audit: AuditService,
    @Inject(EMAIL_QUEUE) private readonly emailQueue: EmailQueueProducer,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async create(input: InviteCreateInput): Promise<InviteDto> {
    const context = requireWorkspaceContext();
    const token = generateInviteToken();

    const { invite, workspaceName, inviterName } = await this.tenantPrisma.run(async (tx) => {
      const existing = await tx.membership.findFirst({
        where: { workspaceId: context.workspaceId, user: { email: input.email } },
        select: { userId: true },
      });
      if (existing) throw new ApiError('CONFLICT_STALE', 'This person is already a member.');

      await this.seats.assertCanAdd(tx, context.workspaceId, { replacingInviteEmail: input.email });

      await tx.invite.deleteMany({
        where: { workspaceId: context.workspaceId, email: input.email, acceptedAt: null },
      });
      const created = await tx.invite.create({
        data: {
          workspaceId: context.workspaceId,
          email: input.email,
          role: input.role,
          tokenHash: hashInviteToken(token),
          invitedBy: context.userId,
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        },
        select: inviteSelect,
      });
      const workspace = await tx.workspace.findFirstOrThrow({
        where: { id: context.workspaceId },
        select: { name: true },
      });
      await this.audit.recordIn(
        tx,
        context,
        AUDIT_ACTIONS.inviteCreated,
        { type: 'invite', id: created.id },
        { email: input.email, role: input.role },
      );
      return {
        invite: created,
        workspaceName: workspace.name,
        inviterName: created.user.name ?? created.user.email,
      };
    });

    this.emailQueue.enqueue(context.userId, {
      template: 'invite',
      to: input.email,
      props: {
        inviterName,
        workspaceName,
        url: `${this.env.APP_URL.replace(/\/$/, '')}/invite/${token}`,
      },
      keyPrefix: 'invite',
      keySeed: invite.id,
    });
    return toDto(invite);
  }

  list(query: PageQuery): Promise<Page<InviteDto>> {
    const { workspaceId } = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const rows = await tx.invite.findMany({
        where: { workspaceId, acceptedAt: null, expiresAt: { gt: new Date() } },
        select: inviteSelect,
        orderBy: { id: 'desc' },
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });
      const items = rows.slice(0, query.limit).map(toDto);
      const last = items[items.length - 1];
      return { items, nextCursor: rows.length > query.limit && last ? last.id : null };
    });
  }

  revoke(inviteId: string): Promise<void> {
    const context = requireWorkspaceContext();
    return this.tenantPrisma.run(async (tx) => {
      const invite = await tx.invite.findFirst({
        where: { id: inviteId, workspaceId: context.workspaceId, acceptedAt: null },
        select: { email: true },
      });
      if (!invite) throw new ApiError('NOT_FOUND', 'Invite not found.');
      const result = await tx.invite.deleteMany({
        where: { id: inviteId, workspaceId: context.workspaceId, acceptedAt: null },
      });
      if (result.count === 0) throw new ApiError('FORBIDDEN', 'You cannot revoke this invite.');
      await this.audit.recordIn(
        tx,
        context,
        AUDIT_ACTIONS.inviteRevoked,
        { type: 'invite', id: inviteId },
        { email: invite.email },
      );
    });
  }
}
