import { Prisma } from './generated/client';
import type { VectorExecutor } from './vector';

export interface MatchableProfileVersion {
  id: string;
  workspaceId: string;
  profileId: string;
  fields: unknown;
  preferences: unknown;
  embedding: number[];
}

interface ProfileVersionRow {
  id: string;
  workspaceId: string;
  profileId: string;
  fields: unknown;
  preferences: unknown;
  embedding: string;
}

function parseVector(text: string): number[] {
  return text
    .slice(1, -1)
    .split(',')
    .map((part) => Number(part));
}

function toMatchable(row: ProfileVersionRow): MatchableProfileVersion {
  return { ...row, embedding: parseVector(row.embedding) };
}

const SELECT_COLUMNS = Prisma.sql`select pv.id, pv.workspace_id as "workspaceId", pv.profile_id as "profileId",
  pv.fields, pv.preferences, pv.embedding::text as embedding
  from company_profiles p
  join profile_versions pv on pv.id = p.current_version_id
  where p.active and pv.embedding is not null`;

export async function listMatchableProfileVersions(
  db: Pick<VectorExecutor, '$queryRaw'>,
): Promise<MatchableProfileVersion[]> {
  const rows = await db.$queryRaw<ProfileVersionRow[]>(
    Prisma.sql`${SELECT_COLUMNS} order by pv.id`,
  );
  return rows.map(toMatchable);
}

export async function findMatchableProfileVersion(
  db: Pick<VectorExecutor, '$queryRaw'>,
  profileVersionId: string,
): Promise<MatchableProfileVersion | null> {
  const rows = await db.$queryRaw<ProfileVersionRow[]>(
    Prisma.sql`${SELECT_COLUMNS} and pv.id = ${profileVersionId}::uuid`,
  );
  const row = rows[0];
  return row ? toMatchable(row) : null;
}
