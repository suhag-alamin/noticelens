import { z } from 'zod';
import { Prisma } from './generated/client';
import type { VectorExecutor } from './vector';

const MAX_ROWS = 1_000;
const NOTIFY_ROLES = ['owner', 'admin', 'member'];

export interface MatchUpsertRow {
  workspaceId: string;
  profileVersionId: string;
  tenderVersionId: string;
  featureScore: number;
  features: Record<string, number>;
}

export interface UpsertedMatch {
  id: string;
  tenderVersionId: string;
  featureScore: number;
  finalScore: number;
  isJudged: boolean;
}

export interface UpsertOptions {
  weightsVersion: string;
  featureShare: number;
}

const rowSchema = z.object({
  workspaceId: z.uuid(),
  profileVersionId: z.uuid(),
  tenderVersionId: z.uuid(),
  featureScore: z.number().min(0).max(100),
  features: z.record(z.string(), z.number()),
});
const optionsSchema = z.object({
  weightsVersion: z.string().min(1),
  featureShare: z.number().min(0).max(1),
});

export async function upsertMatches(
  db: Pick<VectorExecutor, '$queryRaw'>,
  rows: readonly MatchUpsertRow[],
  options: UpsertOptions,
): Promise<UpsertedMatch[]> {
  if (rows.length === 0) return [];
  if (rows.length > MAX_ROWS) throw new Error(`cannot upsert more than ${MAX_ROWS} matches at once`);
  const { weightsVersion, featureShare } = optionsSchema.parse(options);
  const values = rows.map((row) => {
    const parsed = rowSchema.parse(row);
    return Prisma.sql`(${parsed.workspaceId}::uuid, ${parsed.profileVersionId}::uuid,
      ${parsed.tenderVersionId}::uuid, ${parsed.featureScore}::numeric, ${JSON.stringify(parsed.features)}::jsonb,
      ${parsed.featureScore}::numeric, ${weightsVersion})`;
  });
  return db.$queryRaw<UpsertedMatch[]>(Prisma.sql`
    insert into matches (workspace_id, profile_version_id, tender_version_id, feature_score, features,
                         final_score, weights_version)
    values ${Prisma.join(values)}
    on conflict (profile_version_id, tender_version_id) do update set
      feature_score = excluded.feature_score,
      features = excluded.features,
      weights_version = excluded.weights_version,
      final_score = case
        when matches.judge is null then excluded.feature_score
        else round(
          ${featureShare}::numeric * excluded.feature_score
          + (1 - ${featureShare}::numeric) * (50 + 50 * (case when (matches.judge ->> 'relevant')::boolean
              then 1 else -1 end) * (matches.judge ->> 'confidence')::numeric), 2)
      end
    returning id, tender_version_id as "tenderVersionId", feature_score::float8 as "featureScore",
              final_score::float8 as "finalScore", (judge is not null) as "isJudged"`);
}

export async function notifyHighMatches(
  db: Pick<VectorExecutor, '$executeRaw'>,
  matchIds: readonly string[],
  minScore: number,
): Promise<number> {
  if (matchIds.length === 0) return 0;
  const ids = z.array(z.uuid()).max(MAX_ROWS).parse(matchIds);
  return db.$executeRaw(Prisma.sql`
    insert into notifications (workspace_id, user_id, kind, payload)
    select m.workspace_id, ms.user_id, 'match_high',
           jsonb_build_object('matchId', m.id, 'tenderId', v.tender_id,
                              'title', coalesce(v.title_en, v.title_original), 'score', m.final_score)
    from matches m
    join tender_versions v on v.id = m.tender_version_id
    join memberships ms on ms.workspace_id = m.workspace_id and ms.role::text = any(${NOTIFY_ROLES}::text[])
    where m.id = any(${ids}::uuid[]) and m.final_score >= ${minScore} and m.status <> 'dismissed'
    on conflict do nothing`);
}
