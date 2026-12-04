import { Inject, Injectable } from '@nestjs/common';
import {
  INGEST_SOURCE_TED,
  PIPELINE_STATES,
  backfillDays,
  ingestScopeSchema,
  type BackfillAcceptedDto,
  type BackfillRequest,
  type IngestFailureDto,
  type IngestHealthDto,
  type IngestRunDto,
  type IngestRunStatus,
  type Page,
  type PipelineCountsDto,
  type PipelineState,
} from '@noticelens/shared';
import type pg from 'pg';
import { ApiError } from '../errors/api-error';
import { PG_POOL, INGEST_QUEUE } from '../tokens';
import type { IngestQueueProducer } from './ingest-queue.producer';

const RETRYABLE_STAGES = new Set(['fetch', 'normalize', 'upsert']);
const SCHEDULE_MINUTE = 7;
const HOUR_MS = 60 * 60 * 1000;

interface RunRow {
  id: string;
  kind: 'scheduled' | 'backfill';
  status: IngestRunStatus;
  window_from: Date;
  window_to: Date;
  started_at: Date | null;
  finished_at: Date | null;
  fetched: number;
  created_new: number;
  versioned: number;
  unchanged: number;
  failed: number;
  error: string | null;
}

interface FailureRow {
  id: string;
  run_id: string | null;
  publication_number: string | null;
  stage: IngestFailureDto['stage'];
  error: string;
  attempts: number;
  dead_lettered: boolean;
  resolved_at: Date | null;
  created_at: Date;
}

type PageQuery = { cursor?: string | undefined; limit: number };
type FailureState = 'open' | 'dead_lettered' | 'resolved';

const FAILURE_STATE_FILTER: Record<FailureState, string> = {
  open: 'resolved_at is null',
  dead_lettered: 'resolved_at is null and dead_lettered',
  resolved: 'resolved_at is not null',
};

function toPage<Row extends { id: string }, Dto extends { id: string }>(
  rows: Row[],
  limit: number,
  map: (row: Row) => Dto,
): Page<Dto> {
  const items = rows.slice(0, limit).map(map);
  const last = items[items.length - 1];
  return { items, nextCursor: rows.length > limit && last ? last.id : null };
}

export function nextScheduledRun(now: Date): Date {
  const next = new Date(now);
  next.setUTCMinutes(SCHEDULE_MINUTE, 0, 0);
  return next.getTime() > now.getTime() ? next : new Date(next.getTime() + HOUR_MS);
}

@Injectable()
export class IngestAdminService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(INGEST_QUEUE) private readonly queue: IngestQueueProducer,
  ) {}

  async listRuns(query: PageQuery): Promise<Page<IngestRunDto>> {
    const { rows } = await this.pool.query<RunRow>(
      `select id, kind, status, window_from, window_to, started_at, finished_at,
              fetched, created_new, versioned, unchanged, failed, error
       from ingest_runs
       where ($1::uuid is null or id < $1)
       order by id desc
       limit $2`,
      [query.cursor ?? null, query.limit + 1],
    );
    return toPage(rows, query.limit, (row) => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      windowFrom: row.window_from.toISOString(),
      windowTo: row.window_to.toISOString(),
      startedAt: row.started_at?.toISOString() ?? null,
      finishedAt: row.finished_at?.toISOString() ?? null,
      durationMs:
        row.started_at && row.finished_at
          ? row.finished_at.getTime() - row.started_at.getTime()
          : null,
      fetched: row.fetched,
      createdNew: row.created_new,
      versioned: row.versioned,
      unchanged: row.unchanged,
      failed: row.failed,
      error: row.error,
    }));
  }

  async listFailures(query: PageQuery & { state: FailureState }): Promise<Page<IngestFailureDto>> {
    const { rows } = await this.pool.query<FailureRow>(
      `select id, run_id, publication_number, stage, error, attempts, dead_lettered, resolved_at, created_at
       from ingest_failures
       where ${FAILURE_STATE_FILTER[query.state]} and ($1::uuid is null or id < $1)
       order by id desc
       limit $2`,
      [query.cursor ?? null, query.limit + 1],
    );
    return toPage(rows, query.limit, (row) => ({
      id: row.id,
      runId: row.run_id,
      publicationNumber: row.publication_number,
      stage: row.stage,
      error: row.error,
      attempts: row.attempts,
      deadLettered: row.dead_lettered,
      resolvedAt: row.resolved_at?.toISOString() ?? null,
      at: row.created_at.toISOString(),
    }));
  }

  async health(): Promise<IngestHealthDto> {
    const [source, lastRun, failures] = await Promise.all([
      this.pool.query<{ scope: unknown; last_success_published_at: Date | null; enabled: boolean }>(
        'select scope, last_success_published_at, enabled from ingest_sources where code = $1',
        [INGEST_SOURCE_TED],
      ),
      this.pool.query<{ status: IngestRunStatus; finished_at: Date | null }>(
        'select status, finished_at from ingest_runs where source_code = $1 order by id desc limit 1',
        [INGEST_SOURCE_TED],
      ),
      this.pool.query<{ open: string; dead: string }>(
        `select count(*) filter (where resolved_at is null) as open,
                count(*) filter (where resolved_at is null and dead_lettered) as dead
         from ingest_failures`,
      ),
    ]);
    const sourceRow = source.rows[0];
    const run = lastRun.rows[0];
    const counts = failures.rows[0];
    return {
      enabled: sourceRow?.enabled ?? false,
      scope: ingestScopeSchema.parse(sourceRow?.scope ?? {}),
      lastSuccessAt: sourceRow?.last_success_published_at?.toISOString() ?? null,
      lastRun: run
        ? { status: run.status, finishedAt: run.finished_at?.toISOString() ?? null }
        : null,
      openFailures: Number(counts?.open ?? 0),
      deadLettered: Number(counts?.dead ?? 0),
      nextRunAt: nextScheduledRun(new Date()).toISOString(),
    };
  }

  async pipelineCounts(): Promise<PipelineCountsDto> {
    const { rows } = await this.pool.query<{
      pipeline_state: PipelineState;
      total: string;
      with_summary: string;
    }>(
      `select pipeline_state, count(*) as total, count(summary) as with_summary
       from tender_versions where is_current group by pipeline_state`,
    );
    const counts = Object.fromEntries(PIPELINE_STATES.map((state) => [state, 0])) as Record<
      PipelineState,
      number
    >;
    let withSummary = 0;
    for (const row of rows) {
      counts[row.pipeline_state] = Number(row.total);
      withSummary += Number(row.with_summary);
    }
    return { ...counts, withSummary };
  }

  async retryFailure(id: string): Promise<void> {
    const { rows } = await this.pool.query<Pick<FailureRow, 'stage' | 'attempts' | 'resolved_at'>>(
      'select stage, attempts, resolved_at from ingest_failures where id = $1',
      [id],
    );
    const failure = rows[0];
    if (!failure) throw new ApiError('NOT_FOUND', 'Failure not found.');
    if (failure.resolved_at)
      throw new ApiError('CONFLICT_STALE', 'This failure is already resolved.');
    if (!RETRYABLE_STAGES.has(failure.stage)) {
      throw new ApiError(
        'VALIDATION_FAILED',
        `Failures in the ${failure.stage} stage cannot be retried from here yet.`,
      );
    }
    await this.queue.enqueueRetry(id, failure.attempts);
  }

  async backfill(range: BackfillRequest): Promise<BackfillAcceptedDto> {
    const today = new Date().toISOString().slice(0, 10);
    if (range.to > today)
      throw new ApiError('VALIDATION_FAILED', 'A backfill cannot include future dates.');
    const jobKey = await this.queue.enqueueBackfill(range);
    return { jobKey, days: backfillDays(range).length };
  }
}
