import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type TenantClient } from '@noticelens/db';
import {
  AUDIT_ACTIONS,
  type InvitePreviewDto,
  type MemberRole,
  type WorkspaceDetailDto,
} from '@noticelens/shared';
import type pg from 'pg';
import type { AuditService } from '../auth/audit.service';
import type { CurrentUserData } from '../auth/auth.types';
import { ApiError } from '../errors/api-error';
import { AUDIT_SERVICE, PG_POOL, TENANT_CLIENT } from '../tokens';
import { hashInviteToken } from './invite-token';

const INVALID_MESSAGE = 'This invite is invalid or has expired.';

interface InviteLookup {
  id: string;
  workspaceId: string;
  email: string;
  role: MemberRole;
  expiresAt: Date;
}

interface PreviewRow {
  workspace_name: string;
  inviter_name: string | null;
  inviter_email: string;
}

interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

const UNIQUE_VIOLATION = '23505';
const RLS_VIOLATION = '42501';

function isLostAcceptRace(error: unknown): boolean {
  const record = error as {
    code?: unknown;
    meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } };
  } | null;
  if (record?.code === 'P2002') return true;
  const original = record?.meta?.driverAdapterError?.cause?.originalCode;
  return original === UNIQUE_VIOLATION || original === RLS_VIOLATION;
}

function invalid(): ApiError {
  return new ApiError('INVITE_INVALID', INVALID_MESSAGE);
}

@Injectable()
export class InviteAcceptService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(TENANT_CLIENT) private readonly tenant: TenantClient,
    @Inject(AUDIT_SERVICE) private readonly audit: AuditService,
  ) {}

  async preview(token: string): Promise<InvitePreviewDto> {
    const tokenHash = hashInviteToken(token);
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const invite = await this.findUsableInvite(client, tokenHash);
      await client.query("select set_config('app.workspace_id', $1, true)", [invite.workspaceId]);
      const { rows } = await client.query<PreviewRow>(
        `select w.name as workspace_name, u.name as inviter_name, u.email as inviter_email
         from invites i
         join workspaces w on w.id = i.workspace_id and w.deleted_at is null
         join users u on u.id = i.invited_by
         where i.id = $1`,
        [invite.id],
      );
      await client.query('commit');
      const row = rows[0];
      if (!row) throw invalid();
      return {
        workspaceName: row.workspace_name,
        inviterName: row.inviter_name ?? row.inviter_email,
        email: invite.email,
        role: invite.role,
        expiresAt: invite.expiresAt.toISOString(),
      };
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async accept(
    user: CurrentUserData,
    token: string,
    meta: RequestMeta,
  ): Promise<WorkspaceDetailDto> {
    const tokenHash = hashInviteToken(token);
    const invite = await this.lookup(tokenHash);
    if (invite.email.toLowerCase() !== user.email.toLowerCase()) throw invalid();

    try {
      return await this.tenant.withWorkspace(
        { workspaceId: invite.workspaceId, userId: user.id },
        async (tx) => {
          await tx.$queryRaw(
            Prisma.sql`select set_config('app.invite_token_hash', ${tokenHash}, true)`,
          );

          const existing = await tx.membership.findUnique({
            where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: user.id } },
            select: { userId: true },
          });
          if (existing) throw new ApiError('CONFLICT_STALE', 'You are already a member.');

          await tx.membership.create({
            data: { workspaceId: invite.workspaceId, userId: user.id, role: invite.role },
            select: { userId: true },
          });

          const claimed = await tx.invite.updateMany({
            where: { id: invite.id, acceptedAt: null, expiresAt: { gt: new Date() } },
            data: { acceptedAt: new Date() },
          });
          if (claimed.count === 0) throw invalid();
          await this.audit.recordIn(
            tx,
            { workspaceId: invite.workspaceId, userId: user.id, ...meta },
            AUDIT_ACTIONS.inviteAccepted,
            { type: 'invite', id: invite.id },
            { role: invite.role },
          );

          const workspace = await tx.workspace.findFirst({
            where: { id: invite.workspaceId, deletedAt: null },
            include: { subscription: { select: { planCode: true } } },
          });
          if (!workspace) throw invalid();
          return {
            id: workspace.id,
            name: workspace.name,
            slug: workspace.slug,
            country: workspace.country ?? '',
            teamSize: workspace.teamSize,
            plan: (workspace.subscription?.planCode ?? 'free') as WorkspaceDetailDto['plan'],
            role: invite.role,
            createdAt: workspace.createdAt.toISOString(),
          };
        },
      );
    } catch (error) {
      if (isLostAcceptRace(error)) {
        throw new ApiError('CONFLICT_STALE', 'This invite was just used. Reload to continue.');
      }
      throw error;
    }
  }

  private async lookup(tokenHash: string): Promise<InviteLookup> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const invite = await this.findUsableInvite(client, tokenHash);
      await client.query('commit');
      return invite;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async findUsableInvite(client: pg.PoolClient, tokenHash: string): Promise<InviteLookup> {
    const { rows } = await client.query<{
      id: string;
      workspace_id: string;
      email: string;
      role: MemberRole;
      expires_at: Date;
      accepted_at: Date | null;
    }>('select * from app.find_invite($1)', [tokenHash]);
    const row = rows[0];
    if (!row || row.accepted_at || row.expires_at.getTime() <= Date.now()) throw invalid();
    return {
      id: row.id,
      workspaceId: row.workspace_id,
      email: row.email,
      role: row.role,
      expiresAt: row.expires_at,
    };
  }
}
