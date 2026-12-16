import type { Prisma, TenantTx } from '@noticelens/db';
import {
  ENRICH_JOB_SUMMARIZE_EXTRACT,
  SUMMARY_PROMPT_VERSION,
  summarizeJobKey,
  tenderRequirementsOutputSchema,
  tenderSummaryOutputSchema,
  type PipelineState,
  type TenderRequirement,
} from '@noticelens/shared';
import { resolveStageFailures } from '../ingest/failures.js';
import { enqueueOutbox } from '../ingest/outbox.js';
import type { EnrichDeps, StageResult } from './deps';
import { dropUngrounded } from './grounding';
import { canTransition, transitionState } from './pipeline-state';
import { versionDocument } from './sections';
import { loadVersion } from './version-record';

const SUMMARIZABLE_STATES: ReadonlySet<PipelineState> = new Set([
  'embedded',
  'summarized',
  'matched',
]);
const SUMMARY_TASK = 'tender.summarize';
const REQUIREMENTS_TASK = 'tender.requirements';
const SUMMARY_MAX_OUTPUT_TOKENS = 1_500;
const REQUIREMENTS_MAX_OUTPUT_TOKENS = 3_000;

export async function requestSummary(tx: TenantTx, tenderVersionId: string): Promise<boolean> {
  const queued = await enqueueOutbox(tx, [
    {
      queue: 'enrich',
      jobName: ENRICH_JOB_SUMMARIZE_EXTRACT,
      payload: { jobKey: summarizeJobKey(tenderVersionId), tenderVersionId },
    },
  ]);
  return queued.has(summarizeJobKey(tenderVersionId));
}

async function notifyWaiters(deps: EnrichDeps, tenderVersionId: string): Promise<void> {
  if (!deps.notifier) return;
  try {
    const row = await deps.db.db.tenderVersion.findUniqueOrThrow({
      where: { id: tenderVersionId },
      select: { tenderId: true },
    });
    await deps.notifier.summaryReady(tenderVersionId, row.tenderId);
  } catch (err) {
    deps.logger.warn({ err, tenderVersionId }, 'summary waiters could not be notified');
  }
}

export async function summarizeExtract(
  deps: EnrichDeps,
  tenderVersionId: string,
): Promise<StageResult> {
  const version = await loadVersion(deps.db, tenderVersionId);
  if (!SUMMARIZABLE_STATES.has(version.pipelineState)) return 'skipped';
  if (version.hasSummary && version.hasRequirements) return 'skipped';

  const text = versionDocument(version).text;
  const input = { documents: [{ id: 'notice', text }] };
  const common = {
    promptVersion: SUMMARY_PROMPT_VERSION,
    input,
    priority: 'background' as const,
    workspaceId: null,
    cacheScope: 'global' as const,
  };
  const summary = await deps.llm.gateway.generate({
    ...common,
    task: SUMMARY_TASK,
    schema: tenderSummaryOutputSchema,
    maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
  });
  const requirements = await deps.llm.gateway.generate({
    ...common,
    task: REQUIREMENTS_TASK,
    schema: tenderRequirementsOutputSchema,
    maxOutputTokens: REQUIREMENTS_MAX_OUTPUT_TOKENS,
  });
  const grounded = dropUngrounded<TenderRequirement>(requirements.data.requirements, text);
  if (grounded.dropped > 0) {
    deps.logger.info(
      { tenderVersionId, task: REQUIREMENTS_TASK, ungrounded: grounded.dropped },
      'dropped ungrounded requirements',
    );
  }

  await deps.db.transaction(async (tx) => {
    await tx.tenderVersion.update({
      where: { id: tenderVersionId },
      data: {
        summary: summary.data as Prisma.InputJsonObject,
        requirements: grounded.kept as unknown as Prisma.InputJsonArray,
      },
    });
    const current = await tx.tenderVersion.findUniqueOrThrow({
      where: { id: tenderVersionId },
      select: { pipelineState: true },
    });
    if (current.pipelineState === 'embedded' && canTransition('embedded', 'summarized')) {
      await transitionState(tx, tenderVersionId, 'summarized');
    }
    await resolveStageFailures(tx, version.publicationNumber, 'summarize');
  });
  await notifyWaiters(deps, tenderVersionId);
  return 'done';
}
