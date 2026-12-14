import {
  notifyHighMatches,
  upsertMatches,
  type MatchUpsertRow,
  type TenantTx,
  type UpsertedMatch,
} from '@noticelens/db';
import {
  ENRICH_JOB_SUMMARIZE_EXTRACT,
  JUDGE_DAILY_LIMIT,
  LAZY_SUMMARY_MIN_FEATURE_SCORE,
  MATCH_CONFIG,
  MATCH_JOB_JUDGE,
  MATCH_WEIGHTS_VERSION,
  judgeJobKey,
  summarizeJobKey,
  utcDay,
} from '@noticelens/shared';
import { enqueueOutbox, type OutboxEntry } from '../ingest/outbox.js';
import type { MatchDeps } from './deps';
import type { ProfileContext } from './profile-context';

export interface PersistResult {
  matches: UpsertedMatch[];
  judgeQueued: number;
}

export function pickJudgeCandidates(
  matches: readonly UpsertedMatch[],
  remaining: number,
): UpsertedMatch[] {
  if (remaining <= 0) return [];
  return matches
    .filter((match) => !match.isJudged && match.featureScore >= MATCH_CONFIG.judgeMinScore)
    .sort((a, b) => b.featureScore - a.featureScore || a.id.localeCompare(b.id))
    .slice(0, remaining);
}

export async function persistMatches(
  deps: MatchDeps,
  tx: TenantTx,
  profile: ProfileContext,
  scored: readonly MatchUpsertRow[],
): Promise<PersistResult> {
  const matches = await upsertMatches(tx, scored, {
    weightsVersion: MATCH_WEIGHTS_VERSION,
    featureShare: MATCH_CONFIG.featureShare,
  });
  await notifyHighMatches(
    tx,
    matches.filter((match) => match.finalScore >= MATCH_CONFIG.highScore).map((match) => match.id),
    MATCH_CONFIG.highScore,
  );

  const entries: OutboxEntry[] = matches
    .filter((match) => match.featureScore >= LAZY_SUMMARY_MIN_FEATURE_SCORE)
    .map((match) => ({
      queue: 'enrich',
      jobName: ENRICH_JOB_SUMMARIZE_EXTRACT,
      payload: {
        jobKey: summarizeJobKey(match.tenderVersionId),
        tenderVersionId: match.tenderVersionId,
      },
    }));

  let judgeQueued = 0;
  if (deps.llm) {
    const used = await deps.budget.used(profile.profileId, utcDay(deps.now()));
    const picked = pickJudgeCandidates(matches, JUDGE_DAILY_LIMIT - used);
    judgeQueued = picked.length;
    for (const match of picked) {
      entries.push({
        queue: 'llm-judge',
        jobName: MATCH_JOB_JUDGE,
        payload: {
          jobKey: judgeJobKey(match.id),
          workspaceId: profile.workspaceId,
          matchId: match.id,
        },
      });
    }
  }
  await enqueueOutbox(tx, entries);
  return { matches, judgeQueued };
}
