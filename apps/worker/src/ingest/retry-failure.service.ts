import type { WorkerClient } from '@noticelens/db';
import { contentHash } from './canonical.js';
import { recordFailure, resolveFailures } from './failures.js';
import { normalizeNotice } from './normalize.js';
import type { TedNotice } from './ted.client.js';
import { upsertNotice } from './upsert.service.js';

type RetryableStage = 'fetch' | 'normalize' | 'upsert';

function isRetryableStage(stage: string): stage is RetryableStage {
  return stage === 'fetch' || stage === 'normalize' || stage === 'upsert';
}

export type RetryOutcome = 'resolved' | 'failed' | 'skipped';

export interface RetryDeps {
  db: Pick<WorkerClient, 'db' | 'transaction'>;
  ted: { fetchNotice(publicationNumber: string): Promise<TedNotice | null> };
  enqueueEnrichment?: boolean;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

export async function retryFailure(deps: RetryDeps, failureId: string): Promise<RetryOutcome> {
  const failure = await deps.db.db.ingestFailure.findUnique({ where: { id: failureId } });
  if (!failure || failure.resolvedAt !== null) return 'skipped';
  const { publicationNumber, stage } = failure;
  if (publicationNumber === null || !isRetryableStage(stage)) return 'skipped';

  try {
    const raw = await deps.ted.fetchNotice(publicationNumber);
    if (!raw) throw new Error(`notice ${publicationNumber} was not found on TED`);
    const notice = normalizeNotice(raw);
    await deps.db.transaction(async (tx) => {
      await upsertNotice(tx, {
        notice,
        contentHash: contentHash(notice),
        raw,
        enqueueEnrichment: deps.enqueueEnrichment ?? false,
      });
      await resolveFailures(tx, publicationNumber);
    });
    return 'resolved';
  } catch (error) {
    await deps.db.transaction((tx) =>
      recordFailure(tx, {
        runId: failure.runId,
        publicationNumber,
        stage,
        error: messageOf(error),
        attempts: failure.attempts + 1,
      }),
    );
    return 'failed';
  }
}
