import { Module } from '@nestjs/common';
import type { Pool } from 'pg';
import type { Redis } from 'ioredis';
import { HEALTH_CHECKS, HEALTH_TIMEOUT_MS, MIGRATION_PROBE, PG_POOL, REDIS } from '../tokens';
import { HealthController } from './health.controller';
import { type HealthCheck, HealthService } from './health.service';
import { type MigrationProbe, PrismaMigrationProbe } from './migration-probe';

const READINESS_TIMEOUT_MS = 2_000;

@Module({
  controllers: [HealthController],
  providers: [
    HealthService,
    { provide: HEALTH_TIMEOUT_MS, useValue: READINESS_TIMEOUT_MS },
    { provide: MIGRATION_PROBE, useClass: PrismaMigrationProbe },
    {
      provide: HEALTH_CHECKS,
      inject: [PG_POOL, REDIS, MIGRATION_PROBE],
      useFactory: (pool: Pool, redis: Redis, migrations: MigrationProbe): HealthCheck[] => [
        { name: 'database', check: async () => void (await pool.query('select 1')) },
        { name: 'redis', check: async () => void (await redis.ping()) },
        { name: 'migrations', check: () => migrations.assertCurrent() },
      ],
    },
  ],
})
export class HealthModule {}
