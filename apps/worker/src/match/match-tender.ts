import { findMatchInputs, listMatchableProfileVersions } from '@noticelens/db';
import type { EnrichPayload } from '@noticelens/shared';
import { canTransition, transitionState } from '../enrich/pipeline-state';
import { MATCH_ACTOR, type MatchDeps } from './deps';
import { persistMatches } from './persist';
import { buildProfileContext, type ProfileContext } from './profile-context';
import { scoreRows } from './score-rows';

export interface TenderMatchResult {
  profiles: number;
  stored: number;
  failed: number;
}

async function matchOneProfile(
  deps: MatchDeps,
  profile: ProfileContext,
  tenderVersionId: string,
): Promise<number> {
  return deps.db.withWorkspace(
    { workspaceId: profile.workspaceId, userId: MATCH_ACTOR },
    async (tx) => {
      const rows = await findMatchInputs(tx, {
        embedding: profile.embedding,
        tsQuery: profile.tsQuery,
        tenderVersionId,
        ...profile.filter,
      });
      const scored = scoreRows(rows, profile);
      if (scored.length === 0) return 0;
      const { matches } = await persistMatches(deps, tx, profile, scored);
      return matches.length;
    },
  );
}

async function markMatched(deps: MatchDeps, tenderVersionId: string): Promise<void> {
  await deps.db.transaction(async (tx) => {
    const version = await tx.tenderVersion.findUnique({
      where: { id: tenderVersionId },
      select: { pipelineState: true },
    });
    if (version && canTransition(version.pipelineState, 'matched')) {
      await transitionState(tx, tenderVersionId, 'matched');
    }
  });
}

export async function matchTenderAgainstProfiles(
  deps: MatchDeps,
  payload: EnrichPayload,
): Promise<TenderMatchResult> {
  const versions = await listMatchableProfileVersions(deps.db.db);
  let stored = 0;
  let failed = 0;
  let profiles = 0;
  for (const version of versions) {
    const profile = buildProfileContext(version);
    if (!profile) continue;
    profiles += 1;
    try {
      stored += await matchOneProfile(deps, profile, payload.tenderVersionId);
    } catch (error) {
      failed += 1;
      deps.logger.warn({ err: error, profileVersionId: profile.id }, 'tender match failed for profile');
    }
  }
  if (failed > 0) throw new Error(`tender matching failed for ${failed} of ${profiles} profiles`);
  await markMatched(deps, payload.tenderVersionId);
  return { profiles, stored, failed };
}
