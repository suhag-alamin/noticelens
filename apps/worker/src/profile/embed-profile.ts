import { setProfileVersionEmbedding } from '@noticelens/db';
import {
  MATCH_JOB_PROFILE_AGAINST_TENDERS,
  buildProfileCanonicalText,
  matchProfileJobKey,
  profileFieldsSchema,
  profilePreferencesSchema,
  type ProfileEmbedPayload,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import { enqueueOutbox } from '../ingest/outbox.js';
import type { ProfileDeps } from './deps';

export type EmbedResult = 'embedded' | 'skipped';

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
    await enqueueOutbox(tx, [
      {
        queue: 'match',
        jobName: MATCH_JOB_PROFILE_AGAINST_TENDERS,
        payload: {
          jobKey: matchProfileJobKey(payload.profileVersionId),
          workspaceId: payload.workspaceId,
          profileVersionId: payload.profileVersionId,
        },
      },
    ]);
  });
  return 'embedded';
}
