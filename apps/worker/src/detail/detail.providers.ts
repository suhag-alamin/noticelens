import type { Provider } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import type { LlmRuntime } from '@noticelens/llm';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { TenderBidAssistHandler } from '../jobs/tender-bid-assist.handler';
import { TenderChecklistHandler } from '../jobs/tender-checklist.handler';
import { RedisEventPublisher } from '../profile/event-publisher';
import { DETAIL_DEPS, LLM_RUNTIME, LOGGER, REDIS, WORKER_DB } from '../tokens';
import type { DetailDeps } from './deps';

export function detailProviders(env: Env): Provider[] {
  if (!env.DETAIL_ENABLED || !env.DATABASE_URL_WORKER) return [];
  return [
    {
      provide: DETAIL_DEPS,
      inject: [WORKER_DB, { token: LLM_RUNTIME, optional: true }, REDIS, LOGGER],
      useFactory: (
        db: WorkerClient,
        llm: LlmRuntime | undefined,
        redis: Redis,
        logger: Logger,
      ): DetailDeps => {
        if (!llm) throw new Error('DETAIL_ENABLED needs LLM_MODE and its provider settings');
        return { db, llm, events: new RedisEventPublisher(redis), logger };
      },
    },
    TenderChecklistHandler,
    TenderBidAssistHandler,
  ];
}
