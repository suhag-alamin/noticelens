import { Inject, Injectable } from '@nestjs/common';
import {
  PROFILE_EXTRACT_JOB,
  profileExtractPayloadSchema,
  type ProfileExtractPayload,
} from '@noticelens/shared';
import type { ProfileDeps } from '../profile/deps';
import { runExtractJob } from '../profile/extract-profile';
import { PROFILE_DEPS } from '../tokens';
import { JobHandler, type JobLike } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class ProfileExtractHandler extends JobHandler<typeof profileExtractPayloadSchema> {
  readonly queue = 'profile' as const;
  readonly name = PROFILE_EXTRACT_JOB;
  protected readonly schema = profileExtractPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(PROFILE_DEPS) private readonly deps: ProfileDeps,
  ) {
    super(runtime);
  }

  protected execute(payload: ProfileExtractPayload, job: JobLike): Promise<unknown> {
    return runExtractJob(this.deps, payload, job.attemptsMade);
  }
}
