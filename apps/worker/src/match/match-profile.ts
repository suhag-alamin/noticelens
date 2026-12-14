import {
  findMatchCandidates,
  findMatchableProfileVersion,
  setSearchTuning,
} from '@noticelens/db';
import { MATCH_CONFIG, type ProfileMatchPayload } from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import { MATCH_ACTOR, type MatchDeps } from './deps';
import { persistMatches } from './persist';
import { CANDIDATE_LIMITS, buildProfileContext } from './profile-context';
import { scoreRows } from './score-rows';

export type ProfileMatchResult = 'skipped' | { candidates: number; stored: number; judgeQueued: number };

export async function matchProfileAgainstTenders(
  deps: MatchDeps,
  payload: ProfileMatchPayload,
): Promise<ProfileMatchResult> {
  const version = await findMatchableProfileVersion(deps.db.db, payload.profileVersionId);
  if (!version || version.workspaceId !== payload.workspaceId) return 'skipped';
  const profile = buildProfileContext(version);
  if (!profile) throw new UnrecoverableError('stored profile version is invalid');

  return deps.db.withWorkspace(
    { workspaceId: profile.workspaceId, userId: MATCH_ACTOR },
    async (tx) => {
      await setSearchTuning(tx, { efSearch: MATCH_CONFIG.efSearch });
      const rows = await findMatchCandidates(tx, {
        embedding: profile.embedding,
        tsQuery: profile.tsQuery,
        ...profile.filter,
        ...CANDIDATE_LIMITS,
      });
      const scored = scoreRows(rows, profile);
      const { matches, judgeQueued } = await persistMatches(deps, tx, profile, scored);
      deps.logger.info(
        { profileVersionId: profile.id, candidates: rows.length, stored: matches.length, judgeQueued },
        'profile matched against open tenders',
      );
      return { candidates: rows.length, stored: matches.length, judgeQueued };
    },
  );
}
