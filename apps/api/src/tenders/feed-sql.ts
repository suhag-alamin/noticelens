import { Prisma, toVectorLiteral } from '@noticelens/db';
import type { FeedQuery } from '@noticelens/shared';
import { decodeCursor, decodeOffsetCursor } from './cursor';
import { ApiError } from '../errors/api-error';

const CENTS_PER_EUR = 100;

export interface FeedRow {
  matchId: string;
  status: string;
  finalScore: number;
  featureScore: number;
  features: unknown;
  judge: unknown;
  sortKey: string;
  tenderId: string;
  tedPublicationNumber: string;
  titleOriginal: string;
  titleEn: string | null;
  originalLanguage: string | null;
  cpvCodes: string[];
  valueCents: number | null;
  currency: string | null;
  procedureType: string | null;
  lots: unknown;
  publishedAt: Date;
  deadlineAt: Date | null;
  tedUrl: string;
  summary: unknown;
  buyerName: string | null;
  buyerCountry: string | null;
  buyerCity: string | null;
}

export interface FeedPlan {
  query: Prisma.Sql;
  mode: 'keyset' | 'offset';
  offset: number;
  limit: number;
}

const SELECT_COLUMNS = Prisma.sql`
  m.id as "matchId", m.status::text as status, m.final_score::float8 as "finalScore",
  m.feature_score::float8 as "featureScore", m.features, m.judge,
  t.id as "tenderId", t.ted_publication_number as "tedPublicationNumber",
  v.title_original as "titleOriginal", v.title_en as "titleEn", v.original_language as "originalLanguage",
  v.cpv_codes as "cpvCodes", v.estimated_value_cents::float8 as "valueCents", v.currency,
  v.procedure_type as "procedureType", v.lots, v.published_at as "publishedAt",
  v.deadline_at as "deadlineAt", v.ted_url as "tedUrl", v.summary,
  b.name as "buyerName", b.country as "buyerCountry", b.city as "buyerCity"`;

const FROM_CLAUSE = Prisma.sql`
  from matches m
  join tender_versions v on v.id = m.tender_version_id
  join tenders t on t.id = v.tender_id
  left join buyers b on b.id = t.buyer_id`;

function filters(query: FeedQuery, profileVersionId: string): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`m.profile_version_id = ${profileVersionId}::uuid`,
    Prisma.sql`v.is_current and v.archived_at is null and (v.deadline_at is null or v.deadline_at > now())`,
    query.status === undefined
      ? Prisma.sql`m.status <> 'dismissed'`
      : Prisma.sql`m.status = ${query.status}::match_status`,
  ];
  if (query.minScore !== undefined) {
    conditions.push(Prisma.sql`m.final_score >= ${query.minScore}::numeric`);
  }
  if (query.country.length > 0) conditions.push(Prisma.sql`v.country = any(${query.country}::text[])`);
  if (query.cpv.length > 0) {
    const patterns = query.cpv.map((prefix) => `${prefix}%`);
    conditions.push(
      Prisma.sql`exists (select 1 from unnest(v.cpv_codes) code where code like any(${patterns}::text[]))`,
    );
  }
  if (query.valueMin !== undefined) {
    conditions.push(
      Prisma.sql`v.currency = 'EUR' and v.estimated_value_cents >= ${Math.round(query.valueMin * CENTS_PER_EUR)}`,
    );
  }
  if (query.valueMax !== undefined) {
    conditions.push(
      Prisma.sql`v.currency = 'EUR' and v.estimated_value_cents <= ${Math.round(query.valueMax * CENTS_PER_EUR)}`,
    );
  }
  if (query.deadlineBefore !== undefined) {
    conditions.push(Prisma.sql`v.deadline_at <= ${query.deadlineBefore}::timestamptz`);
  }
  if (query.q && query.mode === 'keyword') {
    conditions.push(Prisma.sql`v.search_tsv @@ websearch_to_tsquery('english', ${query.q})`);
  }
  return conditions;
}

const TIMESTAMP_KEY = /^(infinity|\d{4}-\d{2}-\d{2}[ T][\d:.]+(Z|[+-]\d{2}(:?\d{2})?)?)$/;

function isTimestampKey(value: string): boolean {
  return TIMESTAMP_KEY.test(value);
}

function keysetParts(
  query: FeedQuery,
): { sortKey: Prisma.Sql; order: Prisma.Sql; after: (key: string, id: string) => Prisma.Sql; isKeyValid: (key: string) => boolean } {
  if (query.sort === 'deadline') {
    const key = Prisma.sql`coalesce(v.deadline_at, 'infinity'::timestamptz)`;
    return {
      sortKey: Prisma.sql`${key}::text`,
      order: Prisma.sql`${key} asc, m.id asc`,
      isKeyValid: isTimestampKey,
      after: (value, id) => Prisma.sql`(${key}, m.id) > (${value}::timestamptz, ${id}::uuid)`,
    };
  }
  if (query.sort === 'published') {
    return {
      sortKey: Prisma.sql`v.published_at::text`,
      order: Prisma.sql`v.published_at desc, m.id desc`,
      isKeyValid: isTimestampKey,
      after: (value, id) => Prisma.sql`(v.published_at, m.id) < (${value}::timestamptz, ${id}::uuid)`,
    };
  }
  return {
    sortKey: Prisma.sql`m.final_score::text`,
    order: Prisma.sql`m.final_score desc, m.id desc`,
    isKeyValid: (value) => /^-?\d+(\.\d+)?$/.test(value),
    after: (value, id) => Prisma.sql`(m.final_score, m.id) < (${value}::numeric, ${id}::uuid)`,
  };
}

function invalidCursor(): ApiError {
  return new ApiError('VALIDATION_FAILED', 'The cursor is not valid.');
}

export function buildKeywordFeed(query: FeedQuery, profileVersionId: string): FeedPlan {
  const parts = keysetParts(query);
  const conditions = filters(query, profileVersionId);
  if (query.cursor !== undefined) {
    const cursor = decodeCursor(query.cursor);
    if (!cursor || typeof cursor.k !== 'string' || !parts.isKeyValid(cursor.k)) throw invalidCursor();
    conditions.push(parts.after(cursor.k, cursor.id));
  }
  return {
    mode: 'keyset',
    offset: 0,
    limit: query.limit,
    query: Prisma.sql`
      select ${SELECT_COLUMNS}, ${parts.sortKey} as "sortKey"
      ${FROM_CLAUSE}
      where ${Prisma.join(conditions, ' and ')}
      order by ${parts.order}
      limit ${query.limit + 1}`,
  };
}

export function buildSemanticFeed(
  query: FeedQuery,
  profileVersionId: string,
  embedding: readonly number[],
  resultCap: number,
): FeedPlan {
  const offset = query.cursor === undefined ? 0 : decodeOffsetCursor(query.cursor);
  if (offset === null) throw invalidCursor();
  const limit = Math.max(0, Math.min(query.limit, resultCap - offset));
  const literal = toVectorLiteral(embedding);
  return {
    mode: 'offset',
    offset,
    limit,
    query: Prisma.sql`
      select ${SELECT_COLUMNS}, s.sim::text as "sortKey"
      ${FROM_CLAUSE}
      cross join lateral (
        select max(1 - (c.embedding <=> ${literal}::vector)) as sim
        from tender_chunks c where c.tender_version_id = v.id and c.embedding is not null
      ) s
      where ${Prisma.join(filters(query, profileVersionId), ' and ')}
      order by s.sim desc nulls last, m.id desc
      limit ${limit + 1} offset ${offset}`,
  };
}
