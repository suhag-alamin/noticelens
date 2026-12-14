import { setProfileVersionEmbedding } from '@noticelens/db';
import {
  MATCH_JOB_PROFILE_BATCH,
  PROFILE_MATCH_BATCH_SIZE,
  buildProfileCanonicalText,
  matchProfileJobKey,
  profileFieldsSchema,
  profilePreferencesSchema,
  type ProfileEmbedPayload,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import { enqueueOutbox, type OutboxEntry } from '../ingest/outbox.js';
import type { ProfileDeps } from './deps';

export type EmbedResult = 'embedded' | 'skipped';

export function chunkIds(ids: readonly string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let start = 0; start < ids.length; start += size) {
    chunks.push(ids.slice(start, start + size));
  }
  return chunks;
}

export async function embedProfileVersion(
  deps: ProfileDeps,
  payload: ProfileEmbedPayload,
): Promise<EmbedResult> {
  const scope = { workspaceId: payload.workspaceId, userId: payload.userId };
  const version = await deps.db.withWorkspace(scope, (tx) =>
    tx.profileVersion.findFirst({
      where: { id: payload.profileVersionId },
      select: { workspaceId: true, fields: true, preferences: true },
    }),
  );
  if (!version || version.workspaceId !== payload.workspaceId) return 'skipped';

  const fields = profileFieldsSchema.safeParse(version.fields);
  const preferences = profilePreferencesSchema.safeParse(version.preferences);
  if (!fields.success || !preferences.success) {
    throw new UnrecoverableError('stored profile version is invalid');
  }
  const vector = await deps.embedder.embedQuery(
    buildProfileCanonicalText(fields.data, preferences.data),
  );
  const openTenders = await deps.db.db.tenderVersion.findMany({
    where: { isCurrent: true, deadlineAt: { gt: new Date() } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  await deps.db.withWorkspace(scope, async (tx) => {
    await setProfileVersionEmbedding(tx, payload.profileVersionId, vector);
    const profile = await tx.companyProfile.findFirst({
      where: {
        workspaceId: payload.workspaceId,
        currentVersionId: payload.profileVersionId,
        active: true,
      },
      select: { id: true },
    });
    if (!profile) return;
    const entries: OutboxEntry[] = chunkIds(
      openTenders.map((tender) => tender.id),
      PROFILE_MATCH_BATCH_SIZE,
    ).map((tenderVersionIds, batch) => ({
      queue: 'match',
      jobName: MATCH_JOB_PROFILE_BATCH,
      payload: {
        jobKey: matchProfileJobKey(payload.profileVersionId, batch),
        workspaceId: payload.workspaceId,
        profileVersionId: payload.profileVersionId,
        batch,
        tenderVersionIds,
      },
    }));
    await enqueueOutbox(tx, entries);
  });
  return 'embedded';
}
