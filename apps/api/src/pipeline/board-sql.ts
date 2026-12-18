import { Prisma } from '@noticelens/db';
import type { BidChoice, BoardItemDto, DbPipelineStage } from '@noticelens/shared';
import { toUserSummary } from '../workspaces/user-summary';

export interface BoardRow {
  id: string;
  tenderId: string;
  profileId: string | null;
  stage: DbPipelineStage;
  position: number;
  version: number;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeEmail: string | null;
  title: string | null;
  buyerName: string | null;
  deadlineAt: Date | null;
  score: number | null;
  decision: BidChoice | null;
  commentCount: number;
}

export interface BoardFilter {
  assigneeId?: string | undefined;
  itemId?: string | undefined;
}

export function boardQuery(filter: BoardFilter): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];
  if (filter.assigneeId) conditions.push(Prisma.sql`p.assignee_id = ${filter.assigneeId}`);
  if (filter.itemId) conditions.push(Prisma.sql`p.id = ${filter.itemId}::uuid`);
  const where = conditions.length > 0 ? Prisma.sql`where ${Prisma.join(conditions, ' and ')}` : Prisma.empty;
  return Prisma.sql`
    select p.id, p.tender_id as "tenderId", p.profile_id as "profileId", p.stage::text as stage,
           p.position::float8 as position, p.version, p.assignee_id as "assigneeId",
           u.name as "assigneeName", u.email as "assigneeEmail",
           coalesce(v.title_en, v.title_original) as title, b.name as "buyerName",
           v.deadline_at as "deadlineAt", m.final_score::float8 as score, d.decision::text as decision,
           (select count(*)::int from comments c where c.item_id = p.id) as "commentCount"
    from pipeline_items p
    join tenders t on t.id = p.tender_id
    left join tender_versions v on v.tender_id = t.id and v.is_current
    left join buyers b on b.id = t.buyer_id
    left join company_profiles cp on cp.id = p.profile_id
    left join matches m on m.profile_version_id = cp.current_version_id and m.tender_version_id = v.id
    left join bid_decisions d on d.item_id = p.id
    left join users u on u.id = p.assignee_id
    ${where}
    order by p.stage, p.position, p.id`;
}

export function toBoardItem(row: BoardRow): BoardItemDto {
  return {
    id: row.id,
    tenderId: row.tenderId,
    profileId: row.profileId,
    stage: row.stage,
    position: row.position,
    version: row.version,
    assignee:
      row.assigneeId && row.assigneeEmail
        ? toUserSummary({ id: row.assigneeId, name: row.assigneeName, email: row.assigneeEmail })
        : null,
    title: row.title ?? 'Untitled tender',
    buyerName: row.buyerName ?? 'Unknown buyer',
    deadline: row.deadlineAt?.toISOString() ?? '',
    score: row.score === null ? null : Math.round(row.score),
    decision: row.decision,
    commentCount: row.commentCount,
  };
}
