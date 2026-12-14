import { z } from 'zod';
import { Prisma } from './generated/client';
import { toVectorLiteral, type VectorExecutor } from './vector';

const MAX_TERMS = 40;
const MAX_WORDS_PER_TERM = 5;
const MIN_WORD_LENGTH = 2;
const MAX_LIMIT = 1_000;
const MAX_COUNTRIES = 60;
const OPEN_STATES = ['embedded', 'summarized', 'matched'] as const;

export interface TenderFilter {
  countries: readonly string[];
  minValueCents: number;
  maxValueCents: number;
}

export interface CandidateLimits {
  vectorLimit: number;
  keywordLimit: number;
  candidateCap: number;
  rrfK: number;
}

export interface MatchCandidatesInput extends TenderFilter, CandidateLimits {
  embedding: readonly number[];
  tsQuery: string;
}

export interface MatchInputsInput extends TenderFilter {
  embedding: readonly number[];
  tsQuery: string;
  tenderVersionId: string;
}

export interface MatchInputRow {
  tenderVersionId: string;
  rrf: number | null;
  cpvCodes: string[];
  country: string | null;
  valueCents: number | null;
  currency: string | null;
  similarity: number | null;
  keywordRank: number;
}

export interface SearchTuning {
  efSearch: number;
}

const limitSchema = z.number().int().min(1).max(MAX_LIMIT);
const filterSchema = z.object({
  countries: z.array(z.string().length(2)).min(1).max(MAX_COUNTRIES),
  minValueCents: z.number().int().min(0),
  maxValueCents: z.number().int().min(0),
});
const candidateSchema = z.object({
  vectorLimit: limitSchema,
  keywordLimit: limitSchema,
  candidateCap: limitSchema,
  rrfK: z.number().int().min(1).max(1_000),
});
const uuidSchema = z.uuid();

export function buildKeywordTsQuery(terms: readonly string[]): string {
  const phrases: string[] = [];
  for (const term of terms) {
    const words = term
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= MIN_WORD_LENGTH)
      .slice(0, MAX_WORDS_PER_TERM);
    if (words.length === 0) continue;
    phrases.push(words.map((word) => `'${word}'`).join(' <-> '));
    if (phrases.length >= MAX_TERMS) break;
  }
  return phrases.join(' | ');
}

function openTenders(filter: TenderFilter): Prisma.Sql {
  const parsed = filterSchema.parse(filter);
  return Prisma.sql`v.is_current and v.archived_at is null and v.deadline_at > now()
    and v.pipeline_state::text = any(${[...OPEN_STATES]}::text[])
    and v.country = any(${parsed.countries}::text[])
    and (v.estimated_value_cents is null or v.currency is distinct from 'EUR'
         or v.estimated_value_cents between ${parsed.minValueCents} and ${parsed.maxValueCents})`;
}

function tsExpression(tsQuery: string): Prisma.Sql | null {
  return tsQuery === '' ? null : Prisma.sql`to_tsquery('english', ${tsQuery})`;
}

function keywordRankColumn(ts: Prisma.Sql | null): Prisma.Sql {
  return ts === null
    ? Prisma.sql`0::float8`
    : Prisma.sql`ts_rank_cd(v.search_tsv, ${ts}, 32)::float8`;
}

export function matchCandidatesQuery(input: MatchCandidatesInput): Prisma.Sql {
  const literal = toVectorLiteral(input.embedding);
  const limits = candidateSchema.parse({
    vectorLimit: input.vectorLimit,
    keywordLimit: input.keywordLimit,
    candidateCap: input.candidateCap,
    rrfK: input.rrfK,
  });
  const open = openTenders(input);
  const ts = tsExpression(input.tsQuery);

  const keywordBranch =
    ts === null
      ? Prisma.sql`select null::uuid as tender_version_id, null::bigint as rnk where false`
      : Prisma.sql`
        select v.id as tender_version_id,
               row_number() over (order by ts_rank_cd(v.search_tsv, ${ts}, 32) desc, v.id) as rnk
        from tender_versions v
        where ${open} and v.search_tsv @@ ${ts}
        order by ts_rank_cd(v.search_tsv, ${ts}, 32) desc, v.id
        limit ${limits.keywordLimit}`;

  return Prisma.sql`
    with vec_chunks as (
      select c.tender_version_id, 1 - (c.embedding <=> ${literal}::vector) as sim
      from tender_chunks c
      join tender_versions v on v.id = c.tender_version_id
      where c.embedding is not null and ${open}
      order by c.embedding <=> ${literal}::vector
      limit ${limits.vectorLimit}
    ),
    vec as (
      select tender_version_id,
             row_number() over (order by max(sim) desc, tender_version_id) as rnk
      from vec_chunks
      group by tender_version_id
    ),
    kw as (${keywordBranch}),
    fused as (
      select coalesce(vec.tender_version_id, kw.tender_version_id) as id,
             (coalesce(1.0 / (${limits.rrfK} + vec.rnk), 0)
              + coalesce(1.0 / (${limits.rrfK} + kw.rnk), 0))::float8 as rrf
      from vec
      full join kw on kw.tender_version_id = vec.tender_version_id
      order by rrf desc, id
      limit ${limits.candidateCap}
    )
    select f.id as "tenderVersionId", f.rrf,
           v.cpv_codes as "cpvCodes", v.country,
           v.estimated_value_cents::float8 as "valueCents", v.currency,
           s.sim::float8 as similarity, ${keywordRankColumn(ts)} as "keywordRank"
    from fused f
    join tender_versions v on v.id = f.id
    cross join lateral (
      select max(1 - (c.embedding <=> ${literal}::vector)) as sim
      from tender_chunks c
      where c.tender_version_id = f.id and c.embedding is not null
    ) s
    order by f.rrf desc, f.id`;
}

export function matchInputsQuery(input: MatchInputsInput): Prisma.Sql {
  const literal = toVectorLiteral(input.embedding);
  const tenderVersionId = uuidSchema.parse(input.tenderVersionId);
  const open = openTenders(input);
  const ts = tsExpression(input.tsQuery);

  return Prisma.sql`
    select v.id as "tenderVersionId", null::float8 as rrf,
           v.cpv_codes as "cpvCodes", v.country,
           v.estimated_value_cents::float8 as "valueCents", v.currency,
           (select max(1 - (c.embedding <=> ${literal}::vector))
              from tender_chunks c
              where c.tender_version_id = v.id and c.embedding is not null)::float8 as similarity,
           ${keywordRankColumn(ts)} as "keywordRank"
    from tender_versions v
    where v.id = ${tenderVersionId}::uuid and ${open}`;
}

export async function setSearchTuning(
  db: Pick<VectorExecutor, '$queryRaw'>,
  tuning: SearchTuning,
): Promise<void> {
  const efSearch = z.number().int().min(1).max(1_000).parse(tuning.efSearch);
  await db.$queryRaw(
    Prisma.sql`select set_config('hnsw.ef_search', ${String(efSearch)}, true),
                      set_config('hnsw.iterative_scan', 'relaxed_order', true)`,
  );
}

export function findMatchCandidates(
  db: Pick<VectorExecutor, '$queryRaw'>,
  input: MatchCandidatesInput,
): Promise<MatchInputRow[]> {
  return db.$queryRaw<MatchInputRow[]>(matchCandidatesQuery(input));
}

export function findMatchInputs(
  db: Pick<VectorExecutor, '$queryRaw'>,
  input: MatchInputsInput,
): Promise<MatchInputRow[]> {
  return db.$queryRaw<MatchInputRow[]>(matchInputsQuery(input));
}
