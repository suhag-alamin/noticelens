import { Inject, Injectable } from '@nestjs/common';
import type { AuditEntryDto, AuditQuery, Page } from '@tenderlens/shared';
import type pg from 'pg';
import { PG_POOL } from '../tokens';

interface AuditRow {
  id: string;
  created_at: Date;
  action: string;
  target_type: string | null;
  target_id: string | null;
  ip: string | null;
  actor_id: string | null;
  actor_email: string | null;
}

@Injectable()
export class AuditQueryService {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async list(adminUserId: string, query: AuditQuery): Promise<Page<AuditEntryDto>> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query("select set_config('app.user_id', $1, true)", [adminUserId]);
      const { rows } = await client.query<AuditRow>(
        `select a.id, a.created_at, a.action, a.target_type, a.target_id, host(a.ip) as ip,
                a.actor_id, u.email as actor_email
         from audit_events a
         left join users u on u.id = a.actor_id
         where ($1::text is null or a.actor_id = $1 or u.email = $1)
           and ($2::text is null or a.action = $2)
           and ($3::timestamptz is null or a.created_at >= $3)
           and ($4::timestamptz is null or a.created_at <= $4)
           and ($5::uuid is null or a.id < $5)
         order by a.id desc
         limit $6`,
        [
          query.actor ?? null,
          query.action ?? null,
          query.from ?? null,
          query.to ?? null,
          query.cursor ?? null,
          query.limit + 1,
        ],
      );
      await client.query('commit');
      const items = rows.slice(0, query.limit).map((row): AuditEntryDto => ({
        id: row.id,
        at: row.created_at.toISOString(),
        actor: row.actor_email ?? row.actor_id ?? 'system',
        action: row.action,
        target: row.target_type ? `${row.target_type}:${row.target_id ?? ''}` : '',
        ip: row.ip ?? '',
      }));
      const last = items[items.length - 1];
      return { items, nextCursor: rows.length > query.limit && last ? last.id : null };
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
