import { Inject, Injectable } from '@nestjs/common';
import { MATCH_JOB_JUDGE, judgePayloadSchema, type JudgePayload } from '@noticelens/shared';
import { runJudge } from '../match/judge';
import type { MatchDeps } from '../match/deps';
import { MATCH_DEPS } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class MatchJudgeHandler extends JobHandler<typeof judgePayloadSchema> {
  readonly queue = 'llm-judge' as const;
  readonly name = MATCH_JOB_JUDGE;
  protected readonly schema = judgePayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(MATCH_DEPS) private readonly deps: MatchDeps,
  ) {
    super(runtime);
  }

  protected execute(payload: JudgePayload): Promise<unknown> {
    return runJudge(this.deps, payload);
  }
}
