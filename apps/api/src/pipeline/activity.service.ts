import { Inject, Injectable } from '@nestjs/common';
import type { TenantTx } from '@noticelens/db';
import {
  type DbPipelineStage,
  type PipelineActivityDto,
  type WorkspaceEventDto,
  handleOf,
  parseMentions,
} from '@noticelens/shared';
import { EntitlementService } from '../billing/entitlement.service';
import { requireWorkspaceContext } from '../common/workspace-context';
import { ApiError } from '../errors/api-error';
import { EventsPublisher } from '../events/events.publisher';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { type UserRow, toUserSummary } from '../workspaces/user-summary';
import { changeEvent } from './pipeline-move';
import { loadItemContext, notifyUsers } from './pipeline-notify';

const HISTORY_LIMIT = 200;

interface EventData {
  from?: DbPipelineStage;
  to?: DbPipelineStage;
  assigneeId?: string | null;
  stage?: DbPipelineStage;
}

@Injectable()
export class ActivityService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
    @Inject(EventsPublisher) private readonly publisher: EventsPublisher,
  ) {}

  history(itemId: string): Promise<PipelineActivityDto[]> {
    return this.tenantPrisma.run(async (tx) => {
      await this.assertItem(tx, itemId);
      const [events, comments] = await Promise.all([
        tx.pipelineEvent.findMany({
          where: { itemId, kind: { not: 'note' } },
          orderBy: { id: 'desc' },
          take: HISTORY_LIMIT,
          include: { user: { select: { id: true, name: true, email: true } } },
        }),
        this.loadComments(tx, itemId),
      ]);
      const assigneeIds = events.flatMap((event) => assigneeOf(event.data));
      const assignees = await this.usersById(tx, assigneeIds);
      const items = [
        ...events.map((event): PipelineActivityDto => {
          const data = event.data as EventData;
          return {
            id: event.id,
            kind: event.kind as PipelineActivityDto['kind'],
            actor: toUserSummary(event.user),
            at: event.createdAt.toISOString(),
            from: data.from ?? null,
            to: data.to ?? data.stage ?? null,
            assignee: data.assigneeId ? (assignees.get(data.assigneeId) ?? null) : null,
            body: null,
            mentions: [],
          };
        }),
        ...comments,
      ];
      return items.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    });
  }

  comments(itemId: string): Promise<PipelineActivityDto[]> {
    return this.tenantPrisma.run(async (tx) => {
      await this.assertItem(tx, itemId);
      return this.loadComments(tx, itemId);
    });
  }

  async addComment(itemId: string, body: string): Promise<PipelineActivityDto> {
    const { userId, workspaceId } = requireWorkspaceContext();
    await this.entitlements.requireFeature({ userId, workspaceId }, 'pipeline');
    const outcome = await this.tenantPrisma.run(async (tx) => {
      const context = await loadItemContext(tx, itemId, userId);
      if (!context) throw new ApiError('NOT_FOUND', 'Pipeline item not found.');
      const members = await this.memberHandles(tx, workspaceId);
      const mentions = parseMentions(body, members, userId);
      const comment = await tx.comment.create({
        data: { workspaceId, itemId, authorId: userId, body, mentions },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
      await tx.pipelineEvent.create({
        data: { workspaceId, itemId, actorId: userId, kind: 'note', data: { commentId: comment.id } },
      });
      const version = await tx.pipelineItem.findFirst({ where: { id: itemId }, select: { version: true } });
      const events: WorkspaceEventDto[] = [
        changeEvent(workspaceId, itemId, version?.version ?? 0, userId, 'note'),
        ...(await notifyUsers(tx, workspaceId, 'mention', mentions, context, { commentId: comment.id })),
      ];
      return { comment: toComment(comment), events };
    });
    await this.publisher.publish(outcome.events);
    return outcome.comment;
  }

  private async memberHandles(
    tx: TenantTx,
    workspaceId: string,
  ): Promise<Array<{ id: string; handle: string }>> {
    const rows = await tx.membership.findMany({
      where: { workspaceId },
      orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
      select: { user: { select: { id: true, email: true } } },
    });
    return rows.map((row) => ({ id: row.user.id, handle: handleOf(row.user.email) }));
  }

  private async loadComments(tx: TenantTx, itemId: string): Promise<PipelineActivityDto[]> {
    const rows = await tx.comment.findMany({
      where: { itemId },
      orderBy: { id: 'desc' },
      take: HISTORY_LIMIT,
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    return rows.map(toComment);
  }

  private async usersById(tx: TenantTx, ids: readonly string[]): Promise<Map<string, ReturnType<typeof toUserSummary>>> {
    if (ids.length === 0) return new Map();
    const rows = await tx.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, name: true, email: true },
    });
    return new Map(rows.map((row) => [row.id, toUserSummary(row)]));
  }

  private async assertItem(tx: TenantTx, itemId: string): Promise<void> {
    const item = await tx.pipelineItem.findFirst({ where: { id: itemId }, select: { id: true } });
    if (!item) throw new ApiError('NOT_FOUND', 'Pipeline item not found.');
  }
}

function assigneeOf(data: unknown): string[] {
  const id = (data as EventData).assigneeId;
  return typeof id === 'string' ? [id] : [];
}

function toComment(row: {
  id: string;
  body: string;
  mentions: string[];
  createdAt: Date;
  user: UserRow;
}): PipelineActivityDto {
  return {
    id: row.id,
    kind: 'comment',
    actor: toUserSummary(row.user),
    at: row.createdAt.toISOString(),
    from: null,
    to: null,
    assignee: null,
    body: row.body,
    mentions: row.mentions,
  };
}
