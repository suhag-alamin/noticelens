import { notifyHighMatches } from '@noticelens/db';
import {
  JUDGE_DAILY_LIMIT,
  JUDGE_MAX_OUTPUT_TOKENS,
  JUDGE_NOTICE_MAX_CHARS,
  MATCH_CONFIG,
  MATCH_JUDGE_PROMPT_VERSION,
  MATCH_JUDGE_TASK,
  blendScore,
  judgeScore,
  matchJudgeOutputSchema,
  utcDay,
  type JudgePayload,
  type StoredJudge,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import { dropUngrounded } from '../enrich/grounding';
import { versionDocument } from '../enrich/sections';
import { loadVersion } from '../enrich/version-record';
import { MATCH_ACTOR, type MatchDeps } from './deps';
import { buildProfileContext } from './profile-context';

export type JudgeResult = 'judged' | 'skipped' | 'over_budget' | 'ungrounded';

interface JudgeInput {
  tenderVersionId: string;
  profileId: string;
  canonicalText: string;
}

function hasCurrentJudge(judge: unknown): boolean {
  if (typeof judge !== 'object' || judge === null) return false;
  return (judge as { promptVersion?: unknown }).promptVersion === MATCH_JUDGE_PROMPT_VERSION;
}

async function loadInput(deps: MatchDeps, payload: JudgePayload): Promise<JudgeInput | null> {
  return deps.db.withWorkspace(
    { workspaceId: payload.workspaceId, userId: MATCH_ACTOR },
    async (tx) => {
      const match = await tx.match.findFirst({
        where: { id: payload.matchId },
        select: { tenderVersionId: true, judge: true, profileVersionId: true },
      });
      if (!match || hasCurrentJudge(match.judge)) return null;
      const version = await tx.profileVersion.findFirst({
        where: { id: match.profileVersionId },
        select: { id: true, workspaceId: true, profileId: true, fields: true, preferences: true },
      });
      if (!version) return null;
      const profile = buildProfileContext({ ...version, embedding: [] });
      if (!profile) throw new UnrecoverableError('stored profile version is invalid');
      return {
        tenderVersionId: match.tenderVersionId,
        profileId: version.profileId,
        canonicalText: profile.canonicalText,
      };
    },
  );
}

export async function runJudge(deps: MatchDeps, payload: JudgePayload): Promise<JudgeResult> {
  const { llm } = deps;
  if (!llm) throw new UnrecoverableError('the LLM gateway is not configured');
  const input = await loadInput(deps, payload);
  if (!input) return 'skipped';

  const version = await loadVersion(deps.db, input.tenderVersionId);
  const noticeText = versionDocument(version).text.slice(0, JUDGE_NOTICE_MAX_CHARS);

  const day = utcDay(deps.now());
  const isClaimed = await deps.budget.claim(input.profileId, day, JUDGE_DAILY_LIMIT);
  if (!isClaimed) return 'over_budget';

  let output;
  try {
    const result = await llm.gateway.generate({
      task: MATCH_JUDGE_TASK,
      promptVersion: MATCH_JUDGE_PROMPT_VERSION,
      input: {
        documents: [
          { id: 'profile', text: input.canonicalText },
          { id: 'notice', text: noticeText },
        ],
      },
      schema: matchJudgeOutputSchema,
      maxOutputTokens: JUDGE_MAX_OUTPUT_TOKENS,
      priority: 'background',
      workspaceId: payload.workspaceId,
      cacheScope: 'workspace',
    });
    output = result.data;
  } catch (error) {
    await deps.budget.release(input.profileId, day);
    throw error;
  }

  const { kept, dropped } = dropUngrounded(output.reasons, noticeText);
  if (kept.length === 0) {
    deps.logger.warn({ matchId: payload.matchId, dropped }, 'judge reasons were not grounded');
    return 'ungrounded';
  }
  const judge: StoredJudge = {
    relevant: output.relevant,
    confidence: output.confidence,
    reasons: kept,
    promptVersion: MATCH_JUDGE_PROMPT_VERSION,
  };
  await storeJudge(deps, payload, judge);
  return 'judged';
}

async function storeJudge(deps: MatchDeps, payload: JudgePayload, judge: StoredJudge): Promise<void> {
  await deps.db.withWorkspace(
    { workspaceId: payload.workspaceId, userId: MATCH_ACTOR },
    async (tx) => {
      const rows = await tx.$queryRaw<Array<{ featureScore: number }>>`
        select feature_score::float8 as "featureScore" from matches where id = ${payload.matchId}::uuid for update`;
      const row = rows[0];
      if (!row) return;
      const finalScore = blendScore(row.featureScore, judgeScore(judge.relevant, judge.confidence));
      await tx.$executeRaw`
        update matches set judge = ${JSON.stringify(judge)}::jsonb, final_score = ${finalScore}::numeric
        where id = ${payload.matchId}::uuid`;
      await notifyHighMatches(tx, [payload.matchId], MATCH_CONFIG.highScore);
    },
  );
}
