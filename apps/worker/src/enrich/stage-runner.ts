import { QuotaDeferred } from '@noticelens/llm';
import {
  MAX_FAILURE_ATTEMPTS,
  QUEUE_CONFIG,
  type IngestFailureStage,
  type PipelineState,
  type QueueName,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import { recordFailure } from '../ingest/failures.js';
import type { EnrichDeps } from './deps';
import { InvalidTransitionError, transitionState } from './pipeline-state';
import { loadVersion, type VersionRecord } from './version-record';

export interface StageContext {
  stage: IngestFailureStage;
  queue: QueueName;
  tenderVersionId: string;
  publicationNumber: string;
  attempt: number;
  failsFrom: PipelineState | null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

async function markFailed(deps: EnrichDeps, context: StageContext): Promise<void> {
  try {
    await deps.db.transaction(async (tx) => {
      const current = await tx.tenderVersion.findUniqueOrThrow({
        where: { id: context.tenderVersionId },
        select: { pipelineState: true },
      });
      if (current.pipelineState !== context.failsFrom) return;
      await transitionState(tx, context.tenderVersionId, 'failed', { failedStage: context.stage });
    });
  } catch (error) {
    if (!(error instanceof InvalidTransitionError)) throw error;
  }
}

export async function runStage<T>(
  deps: EnrichDeps,
  context: StageContext,
  work: () => Promise<T>,
): Promise<T | 'skipped'> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof QuotaDeferred) throw error;
    if (error instanceof InvalidTransitionError) {
      deps.logger.info({ tenderVersionId: context.tenderVersionId }, 'stage lost a race, skipping');
      return 'skipped';
    }
    const attempts = Math.min(context.attempt, MAX_FAILURE_ATTEMPTS);
    await deps.db
      .transaction((tx) =>
        recordFailure(tx, {
          runId: null,
          publicationNumber: context.publicationNumber,
          stage: context.stage,
          error: messageOf(error),
          attempts,
        }),
      )
      .catch((recordError: unknown) => {
        deps.logger.warn({ err: recordError }, 'could not record the enrichment failure');
      });
    const exhausted =
      context.attempt >= QUEUE_CONFIG[context.queue].attempts ||
      error instanceof UnrecoverableError;
    if (exhausted && context.failsFrom) await markFailed(deps, context);
    throw error;
  }
}

export interface EnrichJobSpec {
  stage: IngestFailureStage;
  queue: QueueName;
  failsFrom: PipelineState | null;
}

export async function runEnrichJob<T>(
  deps: EnrichDeps,
  spec: EnrichJobSpec,
  payload: { tenderVersionId: string },
  attempt: number,
  work: (version: VersionRecord) => Promise<T>,
): Promise<T | 'skipped'> {
  const version = await loadVersion(deps.db, payload.tenderVersionId);
  const context: StageContext = {
    ...spec,
    tenderVersionId: payload.tenderVersionId,
    publicationNumber: version.publicationNumber,
    attempt,
  };
  return runStage(deps, context, () => work(version));
}
