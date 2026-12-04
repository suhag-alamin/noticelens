import type { Provider } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import { embedPassages } from '@noticelens/embeddings';
import type { LlmRuntime } from '@noticelens/llm';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { EnrichChunkEmbedHandler } from '../jobs/enrich-chunk-embed.handler';
import { EnrichDetectTranslateHandler } from '../jobs/enrich-detect-translate.handler';
import { EnrichSummarizeExtractHandler } from '../jobs/enrich-summarize-extract.handler';
import { ENRICH_DEPS, LLM_RUNTIME, LOGGER, WORKER_DB } from '../tokens';
import type { EnrichDeps } from './deps';

export function enrichProviders(env: Env): Provider[] {
  if (!env.ENRICH_ENABLED || !env.DATABASE_URL_WORKER) return [];
  return [
    {
      provide: ENRICH_DEPS,
      inject: [WORKER_DB, { token: LLM_RUNTIME, optional: true }, LOGGER],
      useFactory: (db: WorkerClient, llm: LlmRuntime | undefined, logger: Logger): EnrichDeps => {
        if (!llm) throw new Error('ENRICH_ENABLED needs LLM_MODE and its provider settings');
        return { db, llm, embedder: { embedPassages }, logger };
      },
    },
    EnrichDetectTranslateHandler,
    EnrichChunkEmbedHandler,
    EnrichSummarizeExtractHandler,
  ];
}
