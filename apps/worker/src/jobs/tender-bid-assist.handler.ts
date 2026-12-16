import { Inject, Injectable } from '@nestjs/common';
import { TENDER_JOB_BID_ASSIST, tenderAiPayloadSchema, type TenderAiPayload } from '@noticelens/shared';
import { runBidAssist } from '../detail/bid-assist';
import type { DetailDeps } from '../detail/deps';
import { DETAIL_DEPS } from '../tokens';
import { JobHandler } from './job-handler';
import { JobRuntime } from './job-runtime';

@Injectable()
export class TenderBidAssistHandler extends JobHandler<typeof tenderAiPayloadSchema> {
  readonly queue = 'tender-ai' as const;
  readonly name = TENDER_JOB_BID_ASSIST;
  protected readonly schema = tenderAiPayloadSchema;

  constructor(
    @Inject(JobRuntime) runtime: JobRuntime,
    @Inject(DETAIL_DEPS) private readonly deps: DetailDeps,
  ) {
    super(runtime);
  }

  protected execute(payload: TenderAiPayload): Promise<unknown> {
    return runBidAssist(this.deps, payload);
  }
}
