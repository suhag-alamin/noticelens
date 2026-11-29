import { Global, Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ENV, LOGGER, REDIS } from '../tokens';
import { QueueRegistry } from './queue.registry';

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ENV, LOGGER],
      useFactory: (env: Env, logger: Logger): Redis => {
        const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
        redis.on('error', (err) => logger.warn({ err }, 'redis client error'));
        return redis;
      },
    },
    QueueRegistry,
  ],
  exports: [REDIS, QueueRegistry],
})
export class QueueModule {}
