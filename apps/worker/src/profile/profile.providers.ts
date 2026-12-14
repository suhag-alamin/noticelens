import type { Provider } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import { embedQuery } from '@noticelens/embeddings';
import type { LlmRuntime } from '@noticelens/llm';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ProfileEmbedHandler } from '../jobs/profile-embed.handler';
import { ProfileExtractHandler } from '../jobs/profile-extract.handler';
import { LLM_RUNTIME, LOGGER, PROFILE_DEPS, REDIS, WORKER_DB } from '../tokens';
import type { ProfileDeps } from './deps';
import { RedisEventPublisher } from './event-publisher';
import { S3Reader } from './s3-reader';

export function profileProviders(env: Env): Provider[] {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY } = env;
  if (!env.PROFILES_ENABLED || !env.DATABASE_URL_WORKER) return [];
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY || !S3_SECRET_KEY) return [];
  return [
    {
      provide: PROFILE_DEPS,
      inject: [WORKER_DB, { token: LLM_RUNTIME, optional: true }, REDIS, LOGGER],
      useFactory: (
        db: WorkerClient,
        llm: LlmRuntime | undefined,
        redis: Redis,
        logger: Logger,
      ): ProfileDeps => {
        if (!llm) throw new Error('PROFILES_ENABLED needs LLM_MODE and its provider settings');
        return {
          db,
          llm,
          embedder: { embedQuery },
          storage: new S3Reader({
            endpoint: S3_ENDPOINT,
            bucket: S3_BUCKET,
            accessKeyId: S3_ACCESS_KEY,
            secretAccessKey: S3_SECRET_KEY,
            region: env.S3_REGION,
          }),
          events: new RedisEventPublisher(redis),
          logger,
        };
      },
    },
    ProfileExtractHandler,
    ProfileEmbedHandler,
  ];
}
