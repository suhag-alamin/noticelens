import { Inject, Injectable } from '@nestjs/common';
import {
  ENRICH_JOB_SUMMARIZE_EXTRACT,
  enrichPayloadSchema,
  type EnrichPayload,
} from '@noticelens/shared';
import type { EnrichDeps } from '../enrich/deps';
import { summarizeExtract } from '../enrich/summarize-extract';
import { runEnrichJob } from '../enrich/stage-runner';
import { ENRICH_DEPS } from '../tokens';
import { JobHandler, type JobLike } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class EnrichSummarizeExtractHandler extends JobHandler<typeof enrichPayloadSchema> {
  readonly queue = 'enrich' as const;
  readonly name = ENRICH_JOB_SUMMARIZE_EXTRACT;
  protected readonly schema = enrichPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(ENRICH_DEPS) private readonly deps: EnrichDeps,
  ) {
    super(runtime);
  }

  protected async execute(payload: EnrichPayload, job: JobLike): Promise<void> {
    const spec = { stage: 'summarize' as const, queue: this.queue, failsFrom: null };
    await runEnrichJob(this.deps, spec, payload, job.attemptsMade + 1, () =>
      summarizeExtract(this.deps, payload.tenderVersionId),
    );
  }
}
