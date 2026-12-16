import type { TenantTx } from '@noticelens/db';
import {
  tenderRequirementSchema,
  type TenderAiKind,
  type TenderAiPayload,
  type TenderEventDto,
} from '@noticelens/shared';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';
import { versionDocument } from '../enrich/sections';
import { buildProfileContext } from '../match/profile-context';
import type { DetailDeps } from './deps';

export interface TenderContext {
  tenderId: string;
  requirements: z.infer<typeof tenderRequirementSchema>[];
  summary: unknown;
  noticeText: string;
}

const requirementsSchema = z.array(tenderRequirementSchema);

export async function loadTenderContext(
  deps: Pick<DetailDeps, 'db'>,
  tenderVersionId: string,
): Promise<TenderContext> {
  const row = await deps.db.db.tenderVersion.findUnique({
    where: { id: tenderVersionId },
    select: {
      tenderId: true,
      requirements: true,
      summary: true,
      titleOriginal: true,
      descriptionOriginal: true,
      titleEn: true,
      descriptionEn: true,
      lots: true,
    },
  });
  if (!row) throw new UnrecoverableError(`tender version ${tenderVersionId} not found`);
  const requirements = requirementsSchema.safeParse(row.requirements);
  return {
    tenderId: row.tenderId,
    requirements: requirements.success ? requirements.data : [],
    summary: row.summary,
    noticeText: versionDocument(row).text,
  };
}

export async function loadProfileText(
  deps: Pick<DetailDeps, 'db'>,
  payload: TenderAiPayload,
): Promise<string> {
  return deps.db.withWorkspace(
    { workspaceId: payload.workspaceId, userId: payload.userId },
    async (tx) => {
      const version = await tx.profileVersion.findFirst({
        where: { id: payload.profileVersionId },
        select: { id: true, workspaceId: true, profileId: true, fields: true, preferences: true },
      });
      if (!version) throw new UnrecoverableError('profile version not found');
      const profile = buildProfileContext({ ...version, embedding: [] });
      if (!profile) throw new UnrecoverableError('stored profile version is invalid');
      return profile.canonicalText;
    },
  );
}

export async function hasResult(
  tx: TenantTx,
  kind: TenderAiKind,
  payload: TenderAiPayload,
  promptVersion: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ one: number }>>`
    select 1 as one from tender_ai_results
    where workspace_id = ${payload.workspaceId}::uuid and kind = ${kind}
      and profile_version_id = ${payload.profileVersionId}::uuid
      and tender_version_id = ${payload.tenderVersionId}::uuid
      and prompt_version = ${promptVersion}`;
  return rows.length > 0;
}

export async function readResult(
  tx: TenantTx,
  kind: TenderAiKind,
  payload: TenderAiPayload,
  promptVersion: string,
): Promise<unknown> {
  const rows = await tx.$queryRaw<Array<{ result: unknown }>>`
    select result from tender_ai_results
    where workspace_id = ${payload.workspaceId}::uuid and kind = ${kind}
      and profile_version_id = ${payload.profileVersionId}::uuid
      and tender_version_id = ${payload.tenderVersionId}::uuid
      and prompt_version = ${promptVersion}`;
  return rows[0]?.result ?? null;
}

export async function storeResult(
  tx: TenantTx,
  kind: TenderAiKind,
  payload: TenderAiPayload,
  promptVersion: string,
  result: unknown,
): Promise<void> {
  await tx.$executeRaw`
    insert into tender_ai_results
      (workspace_id, kind, profile_version_id, tender_version_id, prompt_version, result, requested_by)
    values (${payload.workspaceId}::uuid, ${kind}, ${payload.profileVersionId}::uuid,
      ${payload.tenderVersionId}::uuid, ${promptVersion}, ${JSON.stringify(result)}::jsonb, ${payload.userId})
    on conflict do nothing`;
}

export async function publishTenderEvent(
  deps: Pick<DetailDeps, 'events' | 'logger'>,
  event: TenderEventDto,
): Promise<void> {
  try {
    await deps.events.publish(event);
  } catch (err) {
    deps.logger.warn({ err }, 'tender event could not be published');
  }
}
