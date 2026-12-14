import type { Provider } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import type { LlmRuntime } from '@noticelens/llm';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { MatchJudgeHandler } from '../jobs/match-judge.handler';
import { MatchProfileHandler } from '../jobs/match-profile.handler';
import { MatchTenderHandler } from '../jobs/match-tender.handler';
import { LLM_RUNTIME, LOGGER, MATCH_DEPS, REDIS, WORKER_DB } from '../tokens';
import type { MatchDeps } from './deps';
import { RedisJudgeBudget } from './redis-budget';

export function matchProviders(env: Env): Provider[] {
  if (!env.MATCH_ENABLED || !env.DATABASE_URL_WORKER) return [];
  return [
    {
      provide: MATCH_DEPS,
      inject: [WORKER_DB, { token: LLM_RUNTIME, optional: true }, REDIS, LOGGER],
      useFactory: (
        db: WorkerClient,
        llm: LlmRuntime | undefined,
        redis: Redis,
        logger: Logger,
      ): MatchDeps => ({
        db,
        llm,
        budget: new RedisJudgeBudget(redis, env.QUEUE_PREFIX),
        logger,
        now: () => new Date(),
      }),
    },
    MatchProfileHandler,
    MatchTenderHandler,
    ...(env.LLM_MODE ? [MatchJudgeHandler] : []),
  ];
}
