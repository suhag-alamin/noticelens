import { Prisma, toVectorLiteral } from '@noticelens/db';
import { CHAT_RRF_K } from '@noticelens/shared';
import { z } from 'zod';

const MAX_LIMIT = 50;
const uuidSchema = z.uuid();
const limitSchema = z.number().int().min(1).max(MAX_LIMIT);

export interface ChatRetrievalInput {
  embedding: readonly number[];
  question: string;
  tenderVersionId: string;
  legLimit: number;
  keep: number;
}

export interface ChatChunkRow {
  id: string;
  section: string;
  content: string;
  similarity: number | null;
  rrf: number;
}

export function chatRetrievalQuery(input: ChatRetrievalInput): Prisma.Sql {
  const literal = toVectorLiteral(input.embedding);
  const versionId = uuidSchema.parse(input.tenderVersionId);
  const legLimit = limitSchema.parse(input.legLimit);
  const keep = limitSchema.parse(input.keep);
  // The materialized scope keeps the vector order an exact scan of one notice. Ordering the
  // table directly would let the planner use the global HNSW index, which post-filters and
  // can return fewer than legLimit chunks of this notice.
  return Prisma.sql`
    with scoped as materialized (
      select id, ord, section, content, embedding,
             to_tsvector('english', content) as tsv
      from tender_chunks
      where tender_version_id = ${versionId}::uuid
    ),
    q as (select websearch_to_tsquery('english', ${input.question}) as tsq),
    vec as (
      select id, row_number() over (order by embedding <=> ${literal}::vector, ord) as rnk
      from scoped
      where embedding is not null
      order by embedding <=> ${literal}::vector, ord
      limit ${legLimit}
    ),
    kw as (
      select s.id, row_number() over (order by ts_rank_cd(s.tsv, q.tsq, 32) desc, s.ord) as rnk
      from scoped s cross join q
      where s.tsv @@ q.tsq
      order by ts_rank_cd(s.tsv, q.tsq, 32) desc, s.ord
      limit ${legLimit}
    ),
    fused as (
      select coalesce(vec.id, kw.id) as id,
             coalesce(1.0 / (${CHAT_RRF_K} + vec.rnk), 0) + coalesce(1.0 / (${CHAT_RRF_K} + kw.rnk), 0) as rrf
      from vec full join kw on kw.id = vec.id
    )
    select s.id, s.section, s.content,
           case when s.embedding is null then null else (1 - (s.embedding <=> ${literal}::vector))::float8 end as similarity,
           f.rrf::float8 as rrf
    from fused f
    join scoped s on s.id = f.id
    order by f.rrf desc, s.ord
    limit ${keep}`;
}
