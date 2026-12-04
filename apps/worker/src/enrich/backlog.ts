import type { WorkerClient } from '@noticelens/db';
import {
  ENRICH_JOB_CHUNK_EMBED,
  ENRICH_JOB_DETECT_TRANSLATE,
  chunkEmbedJobKey,
  detectTranslateJobKey,
  type PipelineState,
} from '@noticelens/shared';
import { enqueueOutbox, type OutboxEntry } from '../ingest/outbox.js';

const BATCH_SIZE = 200;

type BacklogDb = Pick<WorkerClient, 'db' | 'transaction'>;

interface BacklogStage {
  state: PipelineState;
  failedStage: 'translate' | 'embed';
  entry: (tenderVersionId: string) => OutboxEntry;
}

const STAGES: readonly BacklogStage[] = [
  {
    state: 'fetched',
    failedStage: 'translate',
    entry: (tenderVersionId) => ({
      queue: 'enrich',
      jobName: ENRICH_JOB_DETECT_TRANSLATE,
      payload: { jobKey: detectTranslateJobKey(tenderVersionId), tenderVersionId },
    }),
  },
  {
    state: 'translated',
    failedStage: 'embed',
    entry: (tenderVersionId) => ({
      queue: 'embed',
      jobName: ENRICH_JOB_CHUNK_EMBED,
      payload: { jobKey: chunkEmbedJobKey(tenderVersionId), tenderVersionId },
    }),
  },
];

async function enqueueStage(db: BacklogDb, stage: BacklogStage): Promise<number> {
  await db.db.tenderVersion.updateMany({
    where: { isCurrent: true, pipelineState: 'failed', failedStage: stage.failedStage },
    data: { pipelineState: stage.state, failedStage: null },
  });
  let queued = 0;
  let cursor: string | undefined;
  for (;;) {
    const versions = await db.db.tenderVersion.findMany({
      where: { isCurrent: true, pipelineState: stage.state },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: BATCH_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const last = versions.at(-1);
    if (!last) return queued;
    const keys = await db.transaction((tx) =>
      enqueueOutbox(
        tx,
        versions.map(({ id }) => stage.entry(id)),
      ),
    );
    queued += keys.size;
    cursor = last.id;
  }
}

export async function enqueueEnrichBacklog(db: BacklogDb): Promise<number> {
  let queued = 0;
  for (const stage of STAGES) queued += await enqueueStage(db, stage);
  return queued;
}
