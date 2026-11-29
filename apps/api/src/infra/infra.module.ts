import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import pg from 'pg';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ENV, LOGGER, PG_POOL, REDIS } from '../tokens';

const POOL_MAX_CONNECTIONS = 2;
const CONNECT_TIMEOUT_MS = 2_000;
const REDIS_RETRY_CAP_MS = 2_000;

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger): pg.Pool => {
        const pool = new pg.Pool({
          connectionString: env.DATABASE_URL,
          max: POOL_MAX_CONNECTIONS,
          connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
        });
        pool.on('error', (err) => logger.warn({ err }, 'idle postgres client error'));
        return pool;
      },
    },
    {
      provide: REDIS,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger): Redis => {
        const redis = new Redis(env.REDIS_URL, {
          maxRetriesPerRequest: 1,
          connectTimeout: CONNECT_TIMEOUT_MS,
          retryStrategy: (attempt) => Math.min(attempt * 200, REDIS_RETRY_CAP_MS),
        });
        redis.on('error', (err) => logger.warn({ err }, 'redis client error'));
        return redis;
      },
    },
  ],
  exports: [PG_POOL, REDIS],
})
export class InfraModule implements OnApplicationShutdown {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([this.pool.end(), this.redis.quit()]);
    this.redis.disconnect();
  }
}
