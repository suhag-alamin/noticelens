import type { WorkerClient } from '@noticelens/db';
import type { UpsertNoticePayload } from '@noticelens/shared';
import type { Logger } from 'pino';
import { contentHash } from './canonical.js';
import { recordFailure, resolveFailures } from './failures.js';
import { upsertNotice, type UpsertOutcome } from './upsert.service.js';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

export async function processUpsertNotice(
  db: Pick<WorkerClient, 'transaction'>,
  payload: UpsertNoticePayload,
  attempt: number,
  logger?: Pick<Logger, 'warn'>,
  enqueueEnrichment = false,
): Promise<UpsertOutcome> {
  const { notice, raw } = payload;
  try {
    if (contentHash(notice) !== payload.contentHash)
      throw new Error('content hash does not match the notice');
    return await db.transaction(async (tx) => {
      const outcome = await upsertNotice(tx, {
        notice,
        contentHash: payload.contentHash,
        raw,
        enqueueEnrichment,
        ...(payload.fetchedAt ? { fetchedAt: new Date(payload.fetchedAt) } : {}),
      });
      await resolveFailures(tx, notice.publicationNumber);
      return outcome;
    });
  } catch (error) {
    await db
      .transaction((tx) =>
        recordFailure(tx, {
          runId: payload.runId,
          publicationNumber: notice.publicationNumber,
          stage: 'upsert',
          error: messageOf(error),
          attempts: attempt,
        }),
      )
      .catch((recordError: unknown) => {
        logger?.warn({ err: recordError }, 'could not record the upsert failure');
      });
    throw error;
  }
}
