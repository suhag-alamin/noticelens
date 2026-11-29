import { z } from 'zod';
import { Prisma } from './generated/client';

export const EMBEDDING_DIMENSIONS = 384;
const MAX_RESULTS = 100;

const embeddingSchema = z.array(z.number().finite()).length(EMBEDDING_DIMENSIONS);
const limitSchema = z.number().int().min(1).max(MAX_RESULTS);

export interface VectorExecutor {
  $queryRaw: <T = unknown>(query: Prisma.Sql) => Prisma.PrismaPromise<T>;
  $executeRaw: (query: Prisma.Sql) => Prisma.PrismaPromise<number>;
}

export interface ChunkHit {
  id: string;
  tenderVersionId: string;
  ord: number;
  section: string;
  content: string;
  similarity: number;
}

export interface ProfileVersionHit {
  id: string;
  profileId: string;
  version: number;
  similarity: number;
}

export interface ChunkSearchInput {
  embedding: readonly number[];
  limit: number;
  tenderVersionId?: string;
}

export interface ProfileVersionSearchInput {
  embedding: readonly number[];
  limit: number;
}

export function toVectorLiteral(embedding: readonly number[]): string {
  return `[${embeddingSchema.parse(embedding).join(',')}]`;
}

export function chunkSearchQuery(input: ChunkSearchInput): Prisma.Sql {
  const literal = toVectorLiteral(input.embedding);
  const limit = limitSchema.parse(input.limit);
  const versionFilter =
    input.tenderVersionId === undefined
      ? Prisma.empty
      : Prisma.sql`and c.tender_version_id = ${input.tenderVersionId}::uuid`;

  return Prisma.sql`
    select c.id, c.tender_version_id as "tenderVersionId", c.ord, c.section, c.content,
           1 - (c.embedding <=> ${literal}::vector) as similarity
    from tender_chunks c
    join tender_versions v on v.id = c.tender_version_id
    where v.is_current and v.archived_at is null and c.embedding is not null ${versionFilter}
    order by c.embedding <=> ${literal}::vector
    limit ${limit}`;
}

export function profileVersionSearchQuery(input: ProfileVersionSearchInput): Prisma.Sql {
  const literal = toVectorLiteral(input.embedding);
  const limit = limitSchema.parse(input.limit);

  return Prisma.sql`
    select pv.id, pv.profile_id as "profileId", pv.version,
           1 - (pv.embedding <=> ${literal}::vector) as similarity
    from profile_versions pv
    join company_profiles p on p.id = pv.profile_id
    where p.active and p.current_version_id = pv.id and pv.embedding is not null
    order by pv.embedding <=> ${literal}::vector
    limit ${limit}`;
}

export function searchChunksByEmbedding(
  db: Pick<VectorExecutor, '$queryRaw'>,
  input: ChunkSearchInput,
): Promise<ChunkHit[]> {
  return db.$queryRaw<ChunkHit[]>(chunkSearchQuery(input));
}

export function searchProfileVersionsByEmbedding(
  db: Pick<VectorExecutor, '$queryRaw'>,
  input: ProfileVersionSearchInput,
): Promise<ProfileVersionHit[]> {
  return db.$queryRaw<ProfileVersionHit[]>(profileVersionSearchQuery(input));
}

export async function setChunkEmbedding(
  db: Pick<VectorExecutor, '$executeRaw'>,
  chunkId: string,
  embedding: readonly number[],
): Promise<void> {
  const literal = toVectorLiteral(embedding);
  await db.$executeRaw(
    Prisma.sql`update tender_chunks set embedding = ${literal}::vector where id = ${chunkId}::uuid`,
  );
}

export async function setProfileVersionEmbedding(
  db: Pick<VectorExecutor, '$executeRaw'>,
  profileVersionId: string,
  embedding: readonly number[],
): Promise<void> {
  const literal = toVectorLiteral(embedding);
  await db.$executeRaw(
    Prisma.sql`update profile_versions set embedding = ${literal}::vector where id = ${profileVersionId}::uuid`,
  );
}
