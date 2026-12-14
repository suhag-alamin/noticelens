import { Inject, Injectable } from '@nestjs/common';
import type { TenantTx } from '@noticelens/db';
import {
  SEMANTIC_RESULT_CAP,
  type FeedItemDto,
  type FeedQuery,
  type MatchFeedbackInput,
  type MatchStatus,
  type Page,
  type UpdateMatchStatusInput,
} from '@noticelens/shared';
import { requireWorkspaceContext } from '../common/workspace-context';
import { ApiError } from '../errors/api-error';
import { QUERY_EMBEDDER } from '../tokens';
import { TenantPrismaService } from '../workspaces/tenant-prisma.service';
import { encodeCursor } from './cursor';
import { toFeedItem } from './feed-mapper';
import { buildKeywordFeed, buildSemanticFeed, type FeedPlan, type FeedRow } from './feed-sql';
import type { QueryEmbedder } from './query-embedder';

@Injectable()
export class TendersService {
  constructor(
    @Inject(TenantPrismaService) private readonly tenantPrisma: TenantPrismaService,
    @Inject(QUERY_EMBEDDER) private readonly embedder: QueryEmbedder,
  ) {}

  async feed(query: FeedQuery): Promise<Page<FeedItemDto>> {
    const profileVersionId = await this.tenantPrisma.run((tx) =>
      this.currentVersionId(tx, query.profileId),
    );
    const plan = await this.plan(query, profileVersionId);
    if (plan.limit === 0) return { items: [], nextCursor: null };
    const rows = await this.tenantPrisma.run((tx) => tx.$queryRaw<FeedRow[]>(plan.query));
    const page = rows.slice(0, plan.limit);
    const hasMore = rows.length > plan.limit;
    return {
      items: page.map((row) => toFeedItem(row, query.profileId)),
      nextCursor: hasMore ? this.nextCursor(plan, page) : null,
    };
  }

  async updateStatus(matchId: string, input: UpdateMatchStatusInput): Promise<{ status: MatchStatus }> {
    return this.tenantPrisma.run(async (tx) => {
      const current = await tx.match.findFirst({ where: { id: matchId }, select: { status: true } });
      if (!current) throw new ApiError('NOT_FOUND', 'Match not found.');
      const canMarkSeen = current.status === 'new' || current.status === 'dismissed';
      if (input.status === 'seen' && !canMarkSeen) return { status: current.status };
      await tx.match.update({ where: { id: matchId }, data: { status: input.status } });
      return { status: input.status };
    });
  }

  async feedback(matchId: string, input: MatchFeedbackInput): Promise<void> {
    const { workspaceId, userId } = requireWorkspaceContext();
    await this.tenantPrisma.run(async (tx) => {
      const match = await tx.match.findFirst({ where: { id: matchId }, select: { id: true } });
      if (!match) throw new ApiError('NOT_FOUND', 'Match not found.');
      const comment = input.comment ?? null;
      await tx.matchFeedback.upsert({
        where: { matchId_userId: { matchId, userId } },
        create: { matchId, workspaceId, userId, vote: input.vote, comment },
        update: { vote: input.vote, comment },
      });
    });
  }

  private async currentVersionId(tx: TenantTx, profileId: string): Promise<string> {
    const profile = await tx.companyProfile.findFirst({
      where: { id: profileId, active: true },
      select: { currentVersionId: true },
    });
    if (!profile) throw new ApiError('NOT_FOUND', 'Profile not found.');
    if (!profile.currentVersionId) return '00000000-0000-0000-0000-000000000000';
    return profile.currentVersionId;
  }

  private async plan(query: FeedQuery, profileVersionId: string): Promise<FeedPlan> {
    if (query.mode === 'semantic' && query.q) {
      const embedding = await this.embedder.embed(query.q);
      return buildSemanticFeed(query, profileVersionId, embedding, SEMANTIC_RESULT_CAP);
    }
    return buildKeywordFeed(query, profileVersionId);
  }

  private nextCursor(plan: FeedPlan, page: readonly FeedRow[]): string | null {
    const last = page.at(-1);
    if (!last) return null;
    if (plan.mode === 'offset') {
      const next = plan.offset + page.length;
      return next >= SEMANTIC_RESULT_CAP ? null : encodeCursor({ o: next });
    }
    return encodeCursor({ k: last.sortKey, id: last.matchId });
  }
}
