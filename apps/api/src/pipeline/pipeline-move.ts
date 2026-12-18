import type { TenantTx } from '@noticelens/db';
import {
  type DbPipelineStage,
  type PipelineChangeEventDto,
  type PipelineMoveInput,
  needsRebalance,
  positionBetween,
} from '@noticelens/shared';
import { Prisma } from '@noticelens/db';
import { ApiError } from '../errors/api-error';

export interface CurrentItem {
  id: string;
  stage: DbPipelineStage;
  position: number;
  version: number;
  assigneeId: string | null;
}

export interface MovePlan {
  stage: DbPipelineStage;
  position: number;
  assigneeId: string | null;
  stageChanged: boolean;
  positionChanged: boolean;
  assigneeChanged: boolean;
}

type Neighbour = { id: string; position: number };

async function neighbour(
  tx: TenantTx,
  id: string | null | undefined,
  stage: DbPipelineStage,
  selfId: string,
): Promise<Neighbour | null> {
  if (!id) return null;
  if (id === selfId) throw new ApiError('VALIDATION_FAILED', 'A card cannot be placed next to itself.');
  const found = await tx.pipelineItem.findFirst({
    where: { id, stage },
    select: { id: true, position: true },
  });
  if (!found) throw new ApiError('VALIDATION_FAILED', 'The neighbouring card is not in that stage.');
  return found;
}

async function tailPosition(tx: TenantTx, stage: DbPipelineStage, selfId: string): Promise<number> {
  const last = await tx.pipelineItem.findFirst({
    where: { stage, id: { not: selfId } },
    orderBy: { position: 'desc' },
    select: { position: true },
  });
  return last ? last.position + 1 : 0;
}

async function renumberColumn(tx: TenantTx, stage: DbPipelineStage, selfId: string): Promise<void> {
  const column = await tx.pipelineItem.findMany({
    where: { stage, id: { not: selfId } },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  if (column.length === 0) return;
  const ids = column.map((entry) => entry.id);
  const positions = ids.map((_, index) => index * 2);
  await tx.$executeRaw(Prisma.sql`
    update pipeline_items p set position = u.pos
    from unnest(${ids}::uuid[], ${positions}::float8[]) as u(id, pos)
    where p.id = u.id`);
}

async function adjacent(
  tx: TenantTx,
  stage: DbPipelineStage,
  selfId: string,
  from: Neighbour,
  direction: 'above' | 'below',
): Promise<Neighbour | null> {
  const isAbove = direction === 'above';
  return tx.pipelineItem.findFirst({
    where: {
      stage,
      id: { not: selfId },
      position: isAbove ? { lt: from.position } : { gt: from.position },
    },
    orderBy: { position: isAbove ? 'desc' : 'asc' },
    select: { id: true, position: true },
  });
}

async function resolvePosition(
  tx: TenantTx,
  current: CurrentItem,
  input: PipelineMoveInput,
  stage: DbPipelineStage,
): Promise<number> {
  const hasNeighbours = Boolean(input.afterId) || Boolean(input.beforeId);
  if (!hasNeighbours) return tailPosition(tx, stage, current.id);
  let lower = await neighbour(tx, input.afterId, stage, current.id);
  let upper = await neighbour(tx, input.beforeId, stage, current.id);
  if (lower && !upper) upper = await adjacent(tx, stage, current.id, lower, 'below');
  if (upper && !lower) lower = await adjacent(tx, stage, current.id, upper, 'above');
  if (lower && upper && lower.position >= upper.position) {
    throw new ApiError('VALIDATION_FAILED', 'The neighbouring cards are out of order.');
  }
  if (needsRebalance(lower?.position ?? null, upper?.position ?? null)) {
    await renumberColumn(tx, stage, current.id);
    lower = await neighbour(tx, lower?.id, stage, current.id);
    upper = await neighbour(tx, upper?.id, stage, current.id);
  }
  return positionBetween(lower?.position ?? null, upper?.position ?? null);
}

export async function lockColumns(
  tx: TenantTx,
  workspaceId: string,
  stages: readonly DbPipelineStage[],
): Promise<void> {
  for (const stage of [...new Set(stages)].sort()) {
    await tx.$executeRaw(
      Prisma.sql`select pg_advisory_xact_lock(hashtext(${`${workspaceId}:${stage}`}))`,
    );
  }
}

export async function planMove(
  tx: TenantTx,
  workspaceId: string,
  current: CurrentItem,
  input: PipelineMoveInput,
): Promise<MovePlan> {
  const stage = input.stage ?? current.stage;
  const stageChanged = stage !== current.stage;
  const assigneeId = input.assigneeId === undefined ? current.assigneeId : input.assigneeId;
  const assigneeChanged = assigneeId !== current.assigneeId;
  if (assigneeChanged && assigneeId !== null) {
    const member = await tx.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: assigneeId } },
      select: { userId: true },
    });
    if (!member) throw new ApiError('VALIDATION_FAILED', 'The assignee is not a member of this workspace.');
  }
  const wantsPosition = stageChanged || Boolean(input.afterId) || Boolean(input.beforeId);
  const position = wantsPosition ? await resolvePosition(tx, current, input, stage) : current.position;
  return {
    stage,
    position,
    assigneeId,
    stageChanged,
    positionChanged: position !== current.position,
    assigneeChanged,
  };
}

export function changeEvent(
  workspaceId: string,
  itemId: string,
  version: number,
  actorId: string,
  kind: PipelineChangeEventDto['kind'],
): PipelineChangeEventDto {
  return { type: 'pipeline', workspaceId, itemId, version, actorId, kind };
}
