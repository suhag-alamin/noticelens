import { Inject, Injectable } from '@nestjs/common';
import type { WorkerClient } from '@noticelens/db';
import {
  INGEST_JOB_UPSERT_NOTICE,
  upsertNoticePayloadSchema,
  type UpsertNoticePayload,
} from '@noticelens/shared';
import { processUpsertNotice } from '../ingest/upsert-notice.job.js';
import type { Logger } from 'pino';
import type { Env } from '../config/env';
import { ENV, LOGGER, WORKER_DB } from '../tokens';
import { JobHandler, type JobLike } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class IngestUpsertNoticeHandler extends JobHandler<typeof upsertNoticePayloadSchema> {
  readonly queue = 'ingest' as const;
  readonly name = INGEST_JOB_UPSERT_NOTICE;
  protected readonly schema = upsertNoticePayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(WORKER_DB) private readonly db: WorkerClient,
    @Inject(LOGGER) private readonly logger: Logger,
    @Inject(ENV) private readonly env: Env,
  ) {
    super(runtime);
  }

  protected async execute(payload: UpsertNoticePayload, job: JobLike): Promise<void> {
    await processUpsertNotice(
      this.db,
      payload,
      job.attemptsMade + 1,
      this.logger,
      this.env.ENRICH_ENABLED,
    );
  }
}
