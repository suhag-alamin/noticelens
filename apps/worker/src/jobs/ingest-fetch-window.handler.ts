import { Inject, Injectable } from '@nestjs/common';
import {
  INGEST_JOB_FETCH_WINDOW,
  fetchWindowPayloadSchema,
  type FetchWindowPayload,
} from '@noticelens/shared';
import type { FetchWindowService } from '../ingest/fetch-window.service.js';
import { FETCH_WINDOW_SERVICE } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class IngestFetchWindowHandler extends JobHandler<typeof fetchWindowPayloadSchema> {
  readonly queue = 'ingest' as const;
  readonly name = INGEST_JOB_FETCH_WINDOW;
  protected readonly schema = fetchWindowPayloadSchema;
  protected override readonly schedulerJobs = true;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(FETCH_WINDOW_SERVICE) private readonly service: FetchWindowService,
  ) {
    super(runtime);
  }

  protected async execute(payload: FetchWindowPayload): Promise<void> {
    await this.service.run(payload);
  }
}
