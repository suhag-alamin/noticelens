import { Inject, Injectable } from '@nestjs/common';
import {
  MATCH_JOB_PROFILE_AGAINST_TENDERS,
  profileMatchPayloadSchema,
  type ProfileMatchPayload,
} from '@noticelens/shared';
import type { MatchDeps } from '../match/deps';
import { matchProfileAgainstTenders } from '../match/match-profile';
import { MATCH_DEPS } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class MatchProfileHandler extends JobHandler<typeof profileMatchPayloadSchema> {
  readonly queue = 'match' as const;
  readonly name = MATCH_JOB_PROFILE_AGAINST_TENDERS;
  protected readonly schema = profileMatchPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(MATCH_DEPS) private readonly deps: MatchDeps,
  ) {
    super(runtime);
  }

  protected execute(payload: ProfileMatchPayload): Promise<unknown> {
    return matchProfileAgainstTenders(this.deps, payload);
  }
}
