import type { Provider } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import { createSafeFetch } from '@noticelens/safe-fetch';
import type { Logger } from 'pino';
import { TED_API_HOSTS, type Env } from '../config/env';
import { IngestBackfillHandler } from '../jobs/ingest-backfill.handler';
import { IngestFetchWindowHandler } from '../jobs/ingest-fetch-window.handler';
import { IngestRetryFailureHandler } from '../jobs/ingest-retry-failure.handler';
import { IngestUpsertNoticeHandler } from '../jobs/ingest-upsert-notice.handler';
import { FETCH_WINDOW_SERVICE, LOGGER, TED_CLIENT, WORKER_DB } from '../tokens';
import { createAdvisoryLockAcquirer } from './advisory-lock.js';
import { FetchWindowService } from './fetch-window.service.js';
import { IngestScheduler } from './ingest-scheduler.service.js';
import { OutboxRelayService } from './outbox-relay.service.js';
import { TedClient } from './ted.client.js';

export function ingestProviders(env: Env): Provider[] {
  const databaseUrl = env.DATABASE_URL_WORKER;
  if (!env.INGEST_ENABLED || !databaseUrl) return [];
  return [
    {
      provide: TED_CLIENT,
      useFactory: (): TedClient =>
        new TedClient({
          safeFetch: createSafeFetch({ allowHosts: TED_API_HOSTS }),
          url: env.TED_API_URL,
          ratePerSec: env.TED_RATE_PER_SEC,
        }),
    },
    {
      provide: FETCH_WINDOW_SERVICE,
      inject: [WORKER_DB, TED_CLIENT, LOGGER],
      useFactory: (db: WorkerClient, ted: TedClient, logger: Logger): FetchWindowService =>
        new FetchWindowService({
          db,
          ted,
          logger,
          acquireLock: createAdvisoryLockAcquirer(databaseUrl, (err) =>
            logger.warn({ err }, 'ingest advisory lock connection problem'),
          ),
          initialLookbackDays: env.INGEST_INITIAL_LOOKBACK_DAYS,
        }),
    },
    IngestFetchWindowHandler,
    IngestBackfillHandler,
    IngestUpsertNoticeHandler,
    IngestRetryFailureHandler,
    OutboxRelayService,
    IngestScheduler,
  ];
}
