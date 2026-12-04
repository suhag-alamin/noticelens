import { Inject, Injectable } from '@nestjs/common';
import {
  ENRICH_JOB_DETECT_TRANSLATE,
  enrichPayloadSchema,
  type EnrichPayload,
} from '@noticelens/shared';
import type { EnrichDeps } from '../enrich/deps';
import { detectTranslate } from '../enrich/detect-translate';
import { runEnrichJob } from '../enrich/stage-runner';
import { ENRICH_DEPS } from '../tokens';
import { JobHandler, type JobLike } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class EnrichDetectTranslateHandler extends JobHandler<typeof enrichPayloadSchema> {
  readonly queue = 'enrich' as const;
  readonly name = ENRICH_JOB_DETECT_TRANSLATE;
  protected readonly schema = enrichPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(ENRICH_DEPS) private readonly deps: EnrichDeps,
  ) {
    super(runtime);
  }

  protected async execute(payload: EnrichPayload, job: JobLike): Promise<void> {
    const spec = { stage: 'translate' as const, queue: this.queue, failsFrom: 'fetched' as const };
    await runEnrichJob(this.deps, spec, payload, job.attemptsMade + 1, () =>
      detectTranslate(this.deps, payload.tenderVersionId),
    );
  }
}
