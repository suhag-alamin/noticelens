import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type TenantTx } from '@noticelens/db';
import type {
  BoardItemDto,
  DbPipelineStage,
  DecisionBody,
  PipelineConflictDetails,
  PipelineCreateInput,
  PipelineMoveInput,
  WorkspaceEventDto,
} from '@noticelens/shared';
import { requireWorkspaceContext } from '../common/workspace-context';
import { EntitlementService } from '../billing/entitlement.service';
import { ApiError } from '../errors/api-error';
import { EventsPublisher } from '../events/events.publisher';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { type BoardRow, boardQuery, toBoardItem } from './board-sql';
import { changeEvent, lockColumns, planMove } from './pipeline-move';
import { loadItemContext, notifyUsers } from './pipeline-notify';

export interface PipelineItemDto {
  id: string;
  tenderId: string;
  profileId: string | null;
  stage: DbPipelineStage;
  version: number;
}

interface Outcome<T> {
  result: T;
  events: WorkspaceEventDto[];
}

const DEFAULT_STAGE: DbPipelineStage = 'watching';

@Injectable()
export class PipelineService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
    @Inject(EventsPublisher) private readonly publisher: EventsPublisher,
  ) {}

  board(assigneeId: string | undefined): Promise<BoardItemDto[]> {
    return this.tenantPrisma.run(async (tx) => {
      const rows = await tx.$queryRaw<BoardRow[]>(boardQuery({ assigneeId }));
      return rows.map(toBoardItem);
    });
  }

  async create(input: PipelineCreateInput): Promise<PipelineItemDto> {
    const { userId, workspaceId } = requireWorkspaceContext();
    await this.entitlements.requireFeature({ userId, workspaceId }, 'pipeline');
    const outcome = await this.tenantPrisma.run(async (tx): Promise<Outcome<PipelineItemDto>> => {
      await this.assertReferences(tx, input);
      await lockColumns(tx, workspaceId, [input.stage ?? DEFAULT_STAGE]);
      const inserted = await this.insertItem(tx, input);
      if (!inserted) {
        const existing = await tx.pipelineItem.findFirst({ where: { tenderId: input.tenderId } });
        if (!existing) throw new ApiError('NOT_FOUND', 'Pipeline item not found.');
        return { result: toItemDto(existing), events: [] };
      }
      await tx.pipelineEvent.create({
        data: { workspaceId, itemId: inserted.id, actorId: userId, kind: 'created', data: { stage: inserted.stage } },
      });
      return {
        result: inserted,
        events: [changeEvent(workspaceId, inserted.id, inserted.version, userId, 'created')],
      };
    });
    await this.publisher.publish(outcome.events);
    return outcome.result;
  }

  async move(itemId: string, input: PipelineMoveInput): Promise<BoardItemDto> {
    const { userId, workspaceId } = requireWorkspaceContext();
    await this.entitlements.requireFeature({ userId, workspaceId }, 'pipeline');
    const outcome = await this.tenantPrisma.run(async (tx): Promise<Outcome<BoardItemDto>> => {
      const current = await tx.pipelineItem.findFirst({
        where: { id: itemId },
        select: { id: true, stage: true, position: true, version: true, assigneeId: true },
      });
      if (!current) throw new ApiError('NOT_FOUND', 'Pipeline item not found.');
      if (current.version !== input.version) throw await this.conflict(tx, itemId);
      await lockColumns(tx, workspaceId, [current.stage, input.stage ?? current.stage]);

      const plan = await planMove(tx, workspaceId, current, input);
      if (!plan.stageChanged && !plan.positionChanged && !plan.assigneeChanged) {
        return { result: await this.boardItem(tx, itemId), events: [] };
      }
      const updated = await tx.pipelineItem.updateMany({
        where: { id: itemId, version: input.version },
        data: {
          stage: plan.stage,
          position: plan.position,
          assigneeId: plan.assigneeId,
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (updated.count === 0) throw await this.conflict(tx, itemId);

      const version = input.version + 1;
      const events: WorkspaceEventDto[] = [];
      if (plan.stageChanged) {
        await this.record(tx, itemId, 'stage_changed', { from: current.stage, to: plan.stage });
        events.push(changeEvent(workspaceId, itemId, version, userId, 'stage_changed'));
      } else if (plan.positionChanged) {
        await this.record(tx, itemId, 'moved', { stage: plan.stage });
        events.push(changeEvent(workspaceId, itemId, version, userId, 'moved'));
      }
      if (plan.assigneeChanged) {
        await this.record(tx, itemId, 'assigned', { assigneeId: plan.assigneeId });
        events.push(changeEvent(workspaceId, itemId, version, userId, 'assigned'));
        if (plan.assigneeId && plan.assigneeId !== userId) {
          const context = await loadItemContext(tx, itemId, userId);
          if (context) events.push(...(await notifyUsers(tx, workspaceId, 'assigned', [plan.assigneeId], context)));
        }
      }
      return { result: await this.boardItem(tx, itemId), events };
    });
    await this.publisher.publish(outcome.events);
    return outcome.result;
  }

  async decide(itemId: string, body: DecisionBody): Promise<{ decision: string; reason: string }> {
    const { userId, workspaceId } = requireWorkspaceContext();
    await this.entitlements.requireFeature({ userId, workspaceId }, 'pipeline');
    return this.tenantPrisma.run(async (tx) => {
      const item = await tx.pipelineItem.findFirst({ where: { id: itemId }, select: { id: true } });
      if (!item) throw new ApiError('NOT_FOUND', 'Pipeline item not found.');
      const data = { decision: body.decision, reason: body.reason, decidedBy: userId, decidedAt: new Date() };
      await tx.bidDecision.upsert({
        where: { itemId },
        update: data,
        create: { itemId, workspaceId, ...data },
      });
      return { decision: body.decision, reason: body.reason };
    });
  }

  private async assertReferences(tx: TenantTx, input: PipelineCreateInput): Promise<void> {
    const tender = await tx.tender.findUnique({ where: { id: input.tenderId }, select: { id: true } });
    if (!tender) throw new ApiError('NOT_FOUND', 'Tender not found.');
    if (!input.profileId) return;
    const profile = await tx.companyProfile.findFirst({
      where: { id: input.profileId, active: true },
      select: { id: true },
    });
    if (!profile) throw new ApiError('NOT_FOUND', 'Profile not found.');
  }

  private async insertItem(tx: TenantTx, input: PipelineCreateInput): Promise<PipelineItemDto | null> {
    const { userId, workspaceId } = requireWorkspaceContext();
    const stage = input.stage ?? DEFAULT_STAGE;
    const rows = await tx.$queryRaw<PipelineItemDto[]>(Prisma.sql`
      insert into pipeline_items (workspace_id, tender_id, profile_id, stage, position, created_by)
      select ${workspaceId}::uuid, ${input.tenderId}::uuid, ${input.profileId ?? null}::uuid,
             ${stage}::pipeline_stage,
             coalesce((select max(position) from pipeline_items where stage = ${stage}::pipeline_stage), -1) + 1,
             ${userId}
      on conflict (workspace_id, tender_id) do nothing
      returning id, tender_id as "tenderId", profile_id as "profileId", stage::text as stage, version`);
    return rows[0] ?? null;
  }

  private record(tx: TenantTx, itemId: string, kind: string, data: Prisma.InputJsonObject): Promise<unknown> {
    const { userId, workspaceId } = requireWorkspaceContext();
    return tx.pipelineEvent.create({ data: { workspaceId, itemId, actorId: userId, kind, data } });
  }

  private async boardItem(tx: TenantTx, itemId: string): Promise<BoardItemDto> {
    const rows = await tx.$queryRaw<BoardRow[]>(boardQuery({ itemId }));
    const row = rows[0];
    if (!row) throw new ApiError('NOT_FOUND', 'Pipeline item not found.');
    return toBoardItem(row);
  }

  private async conflict(tx: TenantTx, itemId: string): Promise<ApiError> {
    const [item, last] = await Promise.all([
      tx.pipelineItem.findFirst({ where: { id: itemId }, select: { version: true } }),
      tx.pipelineEvent.findFirst({
        where: { itemId, kind: { not: 'note' } },
        orderBy: { id: 'desc' },
        select: { user: { select: { name: true, email: true } } },
      }),
    ]);
    if (!item) return new ApiError('NOT_FOUND', 'Pipeline item not found.');
    const details: PipelineConflictDetails = {
      currentVersion: item.version,
      updatedBy: last ? (last.user.name ?? last.user.email) : null,
    };
    return new ApiError('CONFLICT_STALE', 'This card was changed by someone else.', { ...details });
  }
}

function toItemDto(item: {
  id: string;
  tenderId: string;
  profileId: string | null;
  stage: string;
  version: number;
}): PipelineItemDto {
  return {
    id: item.id,
    tenderId: item.tenderId,
    profileId: item.profileId,
    stage: item.stage as DbPipelineStage,
    version: item.version,
  };
}
