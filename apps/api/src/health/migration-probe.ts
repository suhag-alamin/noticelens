import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../tokens';

export interface MigrationProbe {
  assertCurrent(): Promise<void>;
}

@Injectable()
export class PrismaMigrationProbe implements MigrationProbe {
  constructor(@Inject(PG_POOL) private readonly pool: Pick<Pool, 'query'>) {}

  async assertCurrent(): Promise<void> {
    const exists = await this.pool.query<{ table: string | null }>(
      "select to_regclass('public._prisma_migrations')::text as table",
    );
    if (exists.rows[0]?.table == null) return;

    const pending = await this.pool.query<{ pending: string }>(
      'select count(*)::text as pending from _prisma_migrations where finished_at is null and rolled_back_at is null',
    );
    const count = Number(pending.rows[0]?.pending ?? 0);
    if (count > 0) throw new Error(`${count} migration(s) pending or failed`);
  }
}
