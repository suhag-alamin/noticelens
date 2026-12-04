import { Inject, Injectable } from '@nestjs/common';
import {
  ENRICH_JOB_CHUNK_EMBED,
  enrichPayloadSchema,
  type EnrichPayload,
} from '@noticelens/shared';
import type { EnrichDeps } from '../enrich/deps';
import { chunkEmbed } from '../enrich/chunk-embed';
import { runEnrichJob } from '../enrich/stage-runner';
import { ENRICH_DEPS } from '../tokens';
import { JobHandler, type JobLike } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class EnrichChunkEmbedHandler extends JobHandler<typeof enrichPayloadSchema> {
  readonly queue = 'embed' as const;
  readonly name = ENRICH_JOB_CHUNK_EMBED;
  protected readonly schema = enrichPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(ENRICH_DEPS) private readonly deps: EnrichDeps,
  ) {
    super(runtime);
  }

  protected async execute(payload: EnrichPayload, job: JobLike): Promise<void> {
    const spec = { stage: 'embed' as const, queue: this.queue, failsFrom: 'translated' as const };
    await runEnrichJob(this.deps, spec, payload, job.attemptsMade + 1, () =>
      chunkEmbed(this.deps, payload.tenderVersionId),
    );
  }
}
