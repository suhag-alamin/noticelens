import type { Provider } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import { embedPassages } from '@noticelens/embeddings';
import type { LlmRuntime } from '@noticelens/llm';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { EnrichChunkEmbedHandler } from '../jobs/enrich-chunk-embed.handler';
import { EnrichDetectTranslateHandler } from '../jobs/enrich-detect-translate.handler';
import { EnrichSummarizeExtractHandler } from '../jobs/enrich-summarize-extract.handler';
import { RedisEventPublisher } from '../profile/event-publisher';
import { ENRICH_DEPS, LLM_RUNTIME, LOGGER, REDIS, WORKER_DB } from '../tokens';
import type { EnrichDeps } from './deps';
import { RedisSummaryNotifier } from './summary-notifier';

export function enrichProviders(env: Env): Provider[] {
  if (!env.ENRICH_ENABLED || !env.DATABASE_URL_WORKER) return [];
  return [
    {
      provide: ENRICH_DEPS,
      inject: [WORKER_DB, { token: LLM_RUNTIME, optional: true }, LOGGER, REDIS],
      useFactory: (
        db: WorkerClient,
        llm: LlmRuntime | undefined,
        logger: Logger,
        redis: Redis,
      ): EnrichDeps => {
        if (!llm) throw new Error('ENRICH_ENABLED needs LLM_MODE and its provider settings');
        return {
          db,
          llm,
          embedder: { embedPassages },
          logger,
          notifier: new RedisSummaryNotifier(redis, env.QUEUE_PREFIX, new RedisEventPublisher(redis)),
        };
      },
    },
    EnrichDetectTranslateHandler,
    EnrichChunkEmbedHandler,
    EnrichSummarizeExtractHandler,
  ];
}
