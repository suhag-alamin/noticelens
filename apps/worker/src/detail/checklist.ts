import {
  CHECKLIST_MAX_OUTPUT_TOKENS,
  CHECKLIST_PROMPT_VERSION,
  CHECKLIST_TASK,
  checklistOutputSchema,
  type StoredChecklist,
  type TenderAiPayload,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import {
  hasResult,
  loadProfileText,
  loadTenderContext,
  publishTenderEvent,
  storeResult,
} from './context';
import type { DetailDeps, DetailResult } from './deps';

const MISSING_EXPLANATION = 'The assistant did not assess this requirement. Check it by hand.';

export async function runChecklist(
  deps: DetailDeps,
  payload: TenderAiPayload,
): Promise<DetailResult> {
  const { llm } = deps;
  if (!llm) throw new UnrecoverableError('the LLM gateway is not configured');
  const scope = { workspaceId: payload.workspaceId, userId: payload.userId };

  const isStored = await deps.db.withWorkspace(scope, (tx) =>
    hasResult(tx, 'checklist', payload, CHECKLIST_PROMPT_VERSION),
  );
  if (isStored) return 'skipped';

  const tender = await loadTenderContext(deps, payload.tenderVersionId);
  const known = new Map(tender.requirements.map((requirement) => [requirement.id, requirement]));
  let items: StoredChecklist['items'] = [];

  if (known.size > 0) {
    const profileText = await loadProfileText(deps, payload);
    const requirements = tender.requirements.map(({ id, text, mandatory }) => ({ id, text, mandatory }));
    const result = await llm.gateway.generate({
      task: CHECKLIST_TASK,
      promptVersion: CHECKLIST_PROMPT_VERSION,
      input: {
        documents: [
          { id: 'requirements', text: JSON.stringify(requirements) },
          { id: 'profile', text: profileText },
        ],
      },
      schema: checklistOutputSchema,
      maxOutputTokens: CHECKLIST_MAX_OUTPUT_TOKENS,
      priority: 'background',
      workspaceId: payload.workspaceId,
      cacheScope: 'workspace',
    });
    const seen = new Set<string>();
    const assessed = result.data.items.filter((item) => {
      if (!known.has(item.requirementId) || seen.has(item.requirementId)) return false;
      seen.add(item.requirementId);
      return true;
    });
    const missing = tender.requirements
      .filter((requirement) => !seen.has(requirement.id))
      .map((requirement) => ({
        requirementId: requirement.id,
        status: 'unclear' as const,
        explanation: MISSING_EXPLANATION,
      }));
    items = [...assessed, ...missing];
    const dropped = result.data.items.length - assessed.length;
    if (dropped > 0) deps.logger.info({ dropped }, 'dropped checklist items with unknown requirements');
  }

  const stored: StoredChecklist = { items, promptVersion: CHECKLIST_PROMPT_VERSION };
  await deps.db.withWorkspace(scope, (tx) =>
    storeResult(tx, 'checklist', payload, CHECKLIST_PROMPT_VERSION, stored),
  );
  await publishTenderEvent(deps, {
    type: 'tender',
    workspaceId: payload.workspaceId,
    tenderId: tender.tenderId,
    kind: 'checklist',
  });
  return 'done';
}
