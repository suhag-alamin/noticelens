import { setChunkEmbedding } from '@noticelens/db';
import { MATCH_JOB_TENDER_AGAINST_PROFILES, matchTenderJobKey } from '@noticelens/shared';
import { resolveStageFailures } from '../ingest/failures.js';
import { enqueueOutbox } from '../ingest/outbox.js';
import { chunkSections } from './chunker';
import type { EnrichDeps, StageResult } from './deps';
import { transitionState } from './pipeline-state';
import { versionDocument } from './sections';
import { loadVersion } from './version-record';

const WRITE_TIMEOUT_MS = 60_000;

export async function chunkEmbed(deps: EnrichDeps, tenderVersionId: string): Promise<StageResult> {
  const version = await loadVersion(deps.db, tenderVersionId);
  if (version.pipelineState !== 'translated') return 'skipped';

  const chunks = chunkSections(versionDocument(version));
  const vectors = await deps.embedder.embedPassages(chunks.map((chunk) => chunk.content));
  if (vectors.length !== chunks.length) {
    throw new Error(`embedder returned ${vectors.length} vectors for ${chunks.length} chunks`);
  }

  await deps.db.transaction(
    async (tx) => {
      await tx.tenderChunk.deleteMany({ where: { tenderVersionId } });
      for (const [index, chunk] of chunks.entries()) {
        const vector = vectors[index];
        if (!vector) throw new Error('missing vector for chunk');
        const row = await tx.tenderChunk.create({
          data: {
            tenderVersionId,
            ord: chunk.ord,
            section: chunk.section,
            content: chunk.content,
            charStart: chunk.charStart,
            charEnd: chunk.charEnd,
          },
          select: { id: true },
        });
        await setChunkEmbedding(tx, row.id, vector);
      }
      await transitionState(tx, tenderVersionId, 'embedded');
      await enqueueOutbox(tx, [
        {
          queue: 'match',
          jobName: MATCH_JOB_TENDER_AGAINST_PROFILES,
          payload: { jobKey: matchTenderJobKey(tenderVersionId), tenderVersionId },
        },
      ]);
      await resolveStageFailures(tx, version.publicationNumber, 'embed');
    },
    { timeoutMs: WRITE_TIMEOUT_MS },
  );
  return 'done';
}
