import { Inject, Injectable } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import {
  INGEST_JOB_RETRY_FAILURE,
  retryFailurePayloadSchema,
  type RetryFailurePayload,
} from '@noticelens/shared';
import { retryFailure } from '../ingest/retry-failure.service.js';
import type { TedClient } from '../ingest/ted.client.js';
import type { Env } from '../config/env';
import { ENV, TED_CLIENT, WORKER_DB } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class IngestRetryFailureHandler extends JobHandler<typeof retryFailurePayloadSchema> {
  readonly queue = 'ingest' as const;
  readonly name = INGEST_JOB_RETRY_FAILURE;
  protected readonly schema = retryFailurePayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(WORKER_DB) private readonly db: WorkerClient,
    @Inject(TED_CLIENT) private readonly ted: TedClient,
    @Inject(ENV) private readonly env: Env,
  ) {
    super(runtime);
  }

  protected async execute(payload: RetryFailurePayload): Promise<void> {
    await retryFailure(
      { db: this.db, ted: this.ted, enqueueEnrichment: this.env.ENRICH_ENABLED },
      payload.failureId,
    );
  }
}
