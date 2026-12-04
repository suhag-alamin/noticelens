import { Prisma, type TenantTx } from '@noticelens/db';
import { MAX_FAILURE_ATTEMPTS, type IngestFailureStage } from '@noticelens/shared';

const MAX_ERROR_LENGTH = 1_000;
const INGESTION_STAGES: readonly IngestFailureStage[] = ['fetch', 'normalize', 'upsert'];

export interface FailureInput {
  runId: string | null;
  publicationNumber: string | null;
  stage: IngestFailureStage;
  error: string;
  attempts?: number;
}

export interface FailureOutcome {
  created: boolean;
  deadLettered: boolean;
}

export async function recordFailure(tx: TenantTx, input: FailureInput): Promise<FailureOutcome> {
  const error = input.error.slice(0, MAX_ERROR_LENGTH);
  const attempts = input.attempts ?? null;
  const rows =
    input.publicationNumber === null
      ? await insertAnonymous(tx, input, error, attempts)
      : await upsertOpen(tx, input.publicationNumber, input, error, attempts);
  const row = rows[0];
  if (!row) throw new Error('failure upsert returned no row');
  return { created: row.created, deadLettered: row.deadLettered };
}

type FailureRow = Array<{ created: boolean; deadLettered: boolean }>;

function insertAnonymous(
  tx: TenantTx,
  input: FailureInput,
  error: string,
  attempts: number | null,
): Promise<FailureRow> {
  const first = attempts ?? 1;
  return tx.$queryRaw<FailureRow>(Prisma.sql`
    insert into ingest_failures (run_id, publication_number, stage, error, attempts, dead_lettered)
    values (${input.runId}::uuid, null, ${input.stage}, ${error}, ${first}, ${first >= MAX_FAILURE_ATTEMPTS})
    returning true as created, dead_lettered as "deadLettered"
  `);
}

function upsertOpen(
  tx: TenantTx,
  publicationNumber: string,
  input: FailureInput,
  error: string,
  attempts: number | null,
): Promise<FailureRow> {
  const first = attempts ?? 1;
  return tx.$queryRaw<FailureRow>(Prisma.sql`
    insert into ingest_failures (run_id, publication_number, stage, error, attempts, dead_lettered)
    values (${input.runId}::uuid, ${publicationNumber}, ${input.stage}, ${error}, ${first}, ${first >= MAX_FAILURE_ATTEMPTS})
    on conflict (publication_number, stage) where resolved_at is null and publication_number is not null
    do update set
      run_id = excluded.run_id,
      error = excluded.error,
      attempts = coalesce(${attempts}::int, ingest_failures.attempts + 1),
      dead_lettered = coalesce(${attempts}::int, ingest_failures.attempts + 1) >= ${MAX_FAILURE_ATTEMPTS}
    returning (xmax = 0) as created, dead_lettered as "deadLettered"
  `);
}

export async function resolveFailures(tx: TenantTx, publicationNumber: string): Promise<number> {
  const result = await tx.ingestFailure.updateMany({
    where: { publicationNumber, stage: { in: [...INGESTION_STAGES] }, resolvedAt: null },
    data: { resolvedAt: new Date() },
  });
  return result.count;
}

export async function resolveStageFailures(
  tx: TenantTx,
  publicationNumber: string,
  stage: IngestFailureStage,
): Promise<number> {
  const result = await tx.ingestFailure.updateMany({
    where: { publicationNumber, stage, resolvedAt: null },
    data: { resolvedAt: new Date() },
  });
  return result.count;
}
