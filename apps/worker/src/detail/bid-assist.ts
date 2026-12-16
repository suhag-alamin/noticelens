import {
  BID_ASSIST_MAX_OUTPUT_TOKENS,
  BID_ASSIST_NOTICE_MAX_CHARS,
  BID_ASSIST_PROMPT_VERSION,
  BID_ASSIST_TASK,
  CHECKLIST_PROMPT_VERSION,
  bidAssistOutputSchema,
  dropUngrounded,
  storedChecklistSchema,
  type BidAssistPoint,
  type StoredBidAssist,
  type TenderAiPayload,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import {
  hasResult,
  loadProfileText,
  loadTenderContext,
  publishTenderEvent,
  readResult,
  storeResult,
} from './context';
import type { DetailDeps, DetailResult } from './deps';

function keepGrounded(points: readonly BidAssistPoint[], notice: string): BidAssistPoint[] {
  const quoted = points.filter((point) => point.quote !== null);
  const grounded = dropUngrounded(
    quoted.map((point) => ({ ...point, quote: point.quote ?? '' })),
    notice,
  );
  const kept = new Set(grounded.kept.map((point) => point.text));
  return points.filter((point) => point.quote === null || kept.has(point.text));
}

export async function runBidAssist(
  deps: DetailDeps,
  payload: TenderAiPayload,
): Promise<DetailResult> {
  const { llm } = deps;
  if (!llm) throw new UnrecoverableError('the LLM gateway is not configured');
  const scope = { workspaceId: payload.workspaceId, userId: payload.userId };

  const isStored = await deps.db.withWorkspace(scope, (tx) =>
    hasResult(tx, 'bid_assist', payload, BID_ASSIST_PROMPT_VERSION),
  );
  if (isStored) return 'skipped';

  const tender = await loadTenderContext(deps, payload.tenderVersionId);
  const profileText = await loadProfileText(deps, payload);
  const notice = tender.noticeText.slice(0, BID_ASSIST_NOTICE_MAX_CHARS);
  const checklist = storedChecklistSchema.safeParse(
    await deps.db.withWorkspace(scope, (tx) =>
      readResult(tx, 'checklist', payload, CHECKLIST_PROMPT_VERSION),
    ),
  );
  const statusById = new Map(
    checklist.success ? checklist.data.items.map((item) => [item.requirementId, item]) : [],
  );
  const checklistDoc = tender.requirements.map((requirement) => ({
    id: requirement.id,
    text: requirement.text,
    mandatory: requirement.mandatory,
    status: statusById.get(requirement.id)?.status ?? 'unclear',
    explanation: statusById.get(requirement.id)?.explanation ?? null,
  }));

  const result = await llm.gateway.generate({
    task: BID_ASSIST_TASK,
    promptVersion: BID_ASSIST_PROMPT_VERSION,
    input: {
      documents: [
        { id: 'notice', text: notice },
        { id: 'summary', text: JSON.stringify(tender.summary ?? {}) },
        { id: 'checklist', text: JSON.stringify(checklistDoc) },
        { id: 'profile', text: profileText },
      ],
    },
    schema: bidAssistOutputSchema,
    maxOutputTokens: BID_ASSIST_MAX_OUTPUT_TOKENS,
    priority: 'background',
    workspaceId: payload.workspaceId,
    cacheScope: 'workspace',
  });

  const output = result.data;
  const stored: StoredBidAssist = {
    ...output,
    strengths: keepGrounded(output.strengths, notice),
    gaps: keepGrounded(output.gaps, notice),
    risks: keepGrounded(output.risks, notice),
    promptVersion: BID_ASSIST_PROMPT_VERSION,
  };
  const dropped =
    output.strengths.length + output.gaps.length + output.risks.length -
    (stored.strengths.length + stored.gaps.length + stored.risks.length);
  if (dropped > 0) deps.logger.info({ dropped }, 'dropped bid assist items with ungrounded quotes');

  await deps.db.withWorkspace(scope, async (tx) => {
    await storeResult(tx, 'bid_assist', payload, BID_ASSIST_PROMPT_VERSION, stored);
    await tx.$executeRaw`
      insert into bid_decisions (item_id, workspace_id, profile_version_id, ai_recommendation)
      select pi.id, pi.workspace_id, ${payload.profileVersionId}::uuid, ${JSON.stringify(stored)}::jsonb
      from pipeline_items pi
      where pi.workspace_id = ${payload.workspaceId}::uuid and pi.tender_id = ${tender.tenderId}::uuid
      on conflict (item_id) do update
        set ai_recommendation = excluded.ai_recommendation,
            profile_version_id = excluded.profile_version_id`;
  });
  await publishTenderEvent(deps, {
    type: 'tender',
    workspaceId: payload.workspaceId,
    tenderId: tender.tenderId,
    kind: 'bid_assist',
  });
  return 'done';
}
