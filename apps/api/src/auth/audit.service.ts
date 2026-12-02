import { isIP } from 'node:net';
import type { TenantTx } from '@noticelens/db';
import type { AuditAction } from '@noticelens/shared';
import type pg from 'pg';
import type { Logger } from 'pino';

const MAX_USER_AGENT_LENGTH = 512;

export interface AuditInput {
  action: AuditAction;
  actorId?: string | null | undefined;
  ip?: string | null | undefined;
  userAgent?: string | null | undefined;
  targetType?: string | undefined;
  targetId?: string | undefined;
  metadata?: Record<string, string | number | boolean | null> | undefined;
}

export interface AuditScope {
  workspaceId: string;
  userId: string;
  ip: string | null;
  userAgent: string | null;
}

export interface AuditTarget {
  type: string;
  id: string;
}

export type AuditMetadata = Record<string, string | number | boolean | null>;

export class AuditService {
  constructor(
    private readonly pool: pg.Pool,
    private readonly logger: Logger,
  ) {}

  async recordIn(
    tx: TenantTx,
    scope: AuditScope,
    action: AuditAction,
    target: AuditTarget,
    metadata: AuditMetadata = {},
  ): Promise<void> {
    await tx.auditEvent.createMany({
      data: [
        {
          workspaceId: scope.workspaceId,
          actorId: scope.userId,
          action,
          targetType: target.type,
          targetId: target.id,
          ip: scope.ip && isIP(scope.ip) ? scope.ip : null,
          userAgent: scope.userAgent ? scope.userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null,
          metadata,
        },
      ],
    });
  }

  async record(input: AuditInput): Promise<void> {
    try {
      await this.pool.query(
        `insert into audit_events (actor_id, action, target_type, target_id, ip, user_agent, metadata)
         values ($1, $2, $3, $4, $5::inet, $6, $7::jsonb)`,
        [
          input.actorId ?? null,
          input.action,
          input.targetType ?? null,
          input.targetId ?? null,
          input.ip && isIP(input.ip) ? input.ip : null,
          input.userAgent ? input.userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null,
          JSON.stringify(input.metadata ?? {}),
        ],
      );
    } catch (err) {
      this.logger.error({ err, action: input.action }, 'audit event could not be written');
    }
  }
}
