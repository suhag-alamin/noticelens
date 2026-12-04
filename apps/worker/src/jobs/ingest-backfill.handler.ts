import { Inject, Injectable } from '@nestjs/common';
import {
  INGEST_JOB_BACKFILL,
  backfillPayloadSchema,
  type BackfillPayload,
} from '@noticelens/shared';
import { runBackfill } from '../ingest/backfill.service.js';
import type { FetchWindowService } from '../ingest/fetch-window.service.js';
import { FETCH_WINDOW_SERVICE } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class IngestBackfillHandler extends JobHandler<typeof backfillPayloadSchema> {
  readonly queue = 'ingest' as const;
  readonly name = INGEST_JOB_BACKFILL;
  protected readonly schema = backfillPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(FETCH_WINDOW_SERVICE) private readonly fetchWindow: FetchWindowService,
  ) {
    super(runtime);
  }

  protected async execute(payload: BackfillPayload): Promise<void> {
    await runBackfill({ fetchWindow: this.fetchWindow }, payload);
  }
}
