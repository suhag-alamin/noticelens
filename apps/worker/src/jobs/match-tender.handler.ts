import { Inject, Injectable } from '@nestjs/common';
import {
  MATCH_JOB_TENDER_AGAINST_PROFILES,
  enrichPayloadSchema,
  type EnrichPayload,
} from '@noticelens/shared';
import type { MatchDeps } from '../match/deps';
import { matchTenderAgainstProfiles } from '../match/match-tender';
import { MATCH_DEPS } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class MatchTenderHandler extends JobHandler<typeof enrichPayloadSchema> {
  readonly queue = 'match' as const;
  readonly name = MATCH_JOB_TENDER_AGAINST_PROFILES;
  protected readonly schema = enrichPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(MATCH_DEPS) private readonly deps: MatchDeps,
  ) {
    super(runtime);
  }

  protected execute(payload: EnrichPayload): Promise<unknown> {
    return matchTenderAgainstProfiles(this.deps, payload);
  }
}
