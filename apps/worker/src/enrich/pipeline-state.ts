import type { TenantTx } from '@noticelens/db';
import type { IngestFailureStage, PipelineState } from '@noticelens/shared';

const ALLOWED: Readonly<Record<PipelineState, readonly PipelineState[]>> = {
  fetched: ['translated', 'failed'],
  translated: ['embedded', 'failed'],
  embedded: ['summarized', 'matched', 'failed'],
  summarized: ['matched', 'failed'],
  matched: ['failed'],
  failed: ['fetched', 'translated'],
};

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: PipelineState,
    readonly to: PipelineState,
  ) {
    super(`invalid pipeline transition ${from} to ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export function canTransition(from: PipelineState, to: PipelineState): boolean {
  return ALLOWED[from].includes(to);
}

export interface TransitionOptions {
  failedStage?: IngestFailureStage;
}

export async function transitionState(
  tx: TenantTx,
  tenderVersionId: string,
  to: PipelineState,
  options: TransitionOptions = {},
): Promise<void> {
  if (to === 'failed' && !options.failedStage) {
    throw new Error('failedStage is required when moving to failed');
  }
  const { pipelineState: from } = await tx.tenderVersion.findUniqueOrThrow({
    where: { id: tenderVersionId },
    select: { pipelineState: true },
  });
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
  const result = await tx.tenderVersion.updateMany({
    where: { id: tenderVersionId, pipelineState: from },
    data: {
      pipelineState: to,
      failedStage: to === 'failed' ? (options.failedStage ?? null) : null,
    },
  });
  if (result.count !== 1) throw new InvalidTransitionError(from, to);
}
