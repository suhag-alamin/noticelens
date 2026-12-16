import { Prisma } from '@noticelens/db';
import { z } from 'zod';
import { TENDER_COLUMNS, type TenderRow } from './tender-row';

const OPEN_STATES = ['embedded', 'summarized', 'matched'] as const;
const CHUNK_CANDIDATES = 100;
const uuidSchema = z.uuid();

export interface SimilarRow extends TenderRow {
  similarity: number;
}

export function similarTendersQuery(tenderId: string, tenderVersionId: string, limit: number): Prisma.Sql {
  uuidSchema.parse(tenderId);
  uuidSchema.parse(tenderVersionId);
  return Prisma.sql`
    with src as (
      select avg(c.embedding) as v
      from tender_chunks c
      where c.tender_version_id = ${tenderVersionId}::uuid and c.embedding is not null
    ),
    near as (
      select c.tender_version_id, 1 - (c.embedding <=> src.v) as sim
      from tender_chunks c
      join tender_versions tv on tv.id = c.tender_version_id
      cross join src
      where src.v is not null and c.embedding is not null
        and tv.is_current and tv.archived_at is null
        and tv.tender_id <> ${tenderId}::uuid
        and (tv.deadline_at is null or tv.deadline_at > now())
        and tv.pipeline_state::text = any(${[...OPEN_STATES]}::text[])
      order by c.embedding <=> src.v
      limit ${CHUNK_CANDIDATES}
    ),
    best as (
      select tender_version_id, max(sim) as sim
      from near
      group by tender_version_id
      order by max(sim) desc, tender_version_id
      limit ${limit}
    )
    select ${TENDER_COLUMNS}, best.sim::float8 as similarity
    from best
    join tender_versions v on v.id = best.tender_version_id
    join tenders t on t.id = v.tender_id
    left join buyers b on b.id = t.buyer_id
    order by best.sim desc, v.id`;
}

