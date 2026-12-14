import { Inject, Injectable } from '@nestjs/common';
import {
  PROFILE_EMBED_JOB,
  profileEmbedPayloadSchema,
  type ProfileEmbedPayload,
} from '@noticelens/shared';
import type { ProfileDeps } from '../profile/deps';
import { embedProfileVersion } from '../profile/embed-profile';
import { PROFILE_DEPS } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class ProfileEmbedHandler extends JobHandler<typeof profileEmbedPayloadSchema> {
  readonly queue = 'profile' as const;
  readonly name = PROFILE_EMBED_JOB;
  protected readonly schema = profileEmbedPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(PROFILE_DEPS) private readonly deps: ProfileDeps,
  ) {
    super(runtime);
  }

  protected execute(payload: ProfileEmbedPayload): Promise<unknown> {
    return embedProfileVersion(this.deps, payload);
  }
}
