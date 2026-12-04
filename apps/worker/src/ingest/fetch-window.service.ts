import type { WorkerClient } from '@noticelens/db';
import {
  INGEST_LOCK_KEY,
  INGEST_SOURCE_TED,
  INGEST_WATERMARK_OVERLAP_DAYS,
  ingestScopeSchema,
  upsertNoticeJobKey,
  type FetchWindowPayload,
  type IngestScope,
  type NormalizedNotice,
} from '@noticelens/shared';
import type { Logger } from 'pino';
import type { AcquireAdvisoryLock } from './advisory-lock.js';
import { contentHash } from './canonical.js';
import { recordFailure } from './failures.js';
import { NormalizationError, normalizeNotice } from './normalize.js';
import { enqueueOutbox, type OutboxEntry } from './outbox.js';
import type { TedNotice } from './ted.client.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_TRANSACTION_TIMEOUT_MS = 60_000;
const MAX_RUN_ERROR_LENGTH = 1_000;

export interface NoticeSource {
  iterate(
    scope: IngestScope,
    from: Date,
    to: Date,
    signal?: AbortSignal,
  ): AsyncIterable<TedNotice[]>;
}

export interface FetchWindowDeps {
  db: Pick<WorkerClient, 'db' | 'transaction'>;
  ted: NoticeSource;
  acquireLock: AcquireAdvisoryLock;
  logger: Logger;
  now?: () => Date;
  initialLookbackDays: number;
}

interface Counters {
  fetched: number;
  createdNew: number;
  versioned: number;
  unchanged: number;
  failed: number;
}

export type FetchWindowResult =
  | { status: 'skipped'; reason: 'locked' | 'source-unavailable' }
  | ({
      status: 'succeeded' | 'partial' | 'failed';
      runId: string;
      error: string | null;
    } & Counters);

interface Candidate {
  notice: NormalizedNotice;
  hash: string;
  raw: TedNotice;
}

interface Classified {
  candidate: Candidate;
  kind: 'new' | 'versioned' | 'unchanged';
}

function emptyCounters(): Counters {
  return { fetched: 0, createdNew: 0, versioned: 0, unchanged: 0, failed: 0 };
}

function addCounters(a: Counters, b: Counters): Counters {
  return {
    fetched: a.fetched + b.fetched,
    createdNew: a.createdNew + b.createdNew,
    versioned: a.versioned + b.versioned,
    unchanged: a.unchanged + b.unchanged,
    failed: a.failed + b.failed,
  };
}

function messageOf(error: unknown): string {
  return (error instanceof Error ? error.message : 'unknown error').slice(0, MAX_RUN_ERROR_LENGTH);
}

export class FetchWindowService {
  private readonly now: () => Date;

  constructor(private readonly deps: FetchWindowDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async run(payload: FetchWindowPayload): Promise<FetchWindowResult> {
    const { db, logger } = this.deps;
    const lock = await this.deps.acquireLock(INGEST_LOCK_KEY);
    if (!lock) {
      logger.info('ingest run skipped, another run holds the lock');
      return { status: 'skipped', reason: 'locked' };
    }
    try {
      const source = await db.db.ingestSource.findUnique({ where: { code: INGEST_SOURCE_TED } });
      if (!source?.enabled) {
        logger.info('ingest run skipped, source missing or disabled');
        return { status: 'skipped', reason: 'source-unavailable' };
      }
      const scope = ingestScopeSchema.parse(source.scope);
      await this.failAbandonedRuns();
      const startedAt = this.now();
      const [from, to] = this.window(payload, source.lastSuccessPublishedAt, startedAt);
      const run = await db.db.ingestRun.create({
        data: {
          sourceCode: INGEST_SOURCE_TED,
          kind: payload.kind,
          windowFrom: from,
          windowTo: to,
          status: 'running',
          startedAt,
        },
      });
      return await this.execute(run.id, payload, scope, from, to);
    } finally {
      await lock.release();
    }
  }

  private window(payload: FetchWindowPayload, watermark: Date | null, now: Date): [Date, Date] {
    if (payload.kind === 'backfill' && payload.windowFrom && payload.windowTo) {
      return [new Date(payload.windowFrom), new Date(payload.windowTo)];
    }
    const base = watermark ?? new Date(now.getTime() - this.deps.initialLookbackDays * DAY_MS);
    return [new Date(base.getTime() - INGEST_WATERMARK_OVERLAP_DAYS * DAY_MS), now];
  }

  private async failAbandonedRuns(): Promise<void> {
    await this.deps.db.db.ingestRun.updateMany({
      where: { sourceCode: INGEST_SOURCE_TED, status: { in: ['pending', 'running'] } },
      data: {
        status: 'failed',
        finishedAt: this.now(),
        error: 'abandoned: the worker stopped before the run finished',
      },
    });
  }

  private async execute(
    runId: string,
    payload: FetchWindowPayload,
    scope: IngestScope,
    from: Date,
    to: Date,
  ): Promise<FetchWindowResult> {
    let counters = emptyCounters();
    try {
      for await (const page of this.deps.ted.iterate(scope, from, to)) {
        counters = await this.processPage(runId, page, counters);
      }
    } catch (error) {
      const message = messageOf(error);
      this.deps.logger.error({ err: error, runId }, 'ingest run failed');
      await this.finish(runId, 'failed', counters, message);
      return { status: 'failed', runId, error: message, ...counters };
    }
    const status = counters.failed > 0 ? 'partial' : 'succeeded';
    await this.finish(runId, status, counters, null);
    if (payload.kind === 'scheduled') {
      await this.deps.db.db.ingestSource.update({
        where: { code: INGEST_SOURCE_TED },
        data: { lastSuccessPublishedAt: to },
      });
    }
    return { status, runId, error: null, ...counters };
  }

  private async finish(
    runId: string,
    status: 'succeeded' | 'partial' | 'failed',
    counters: Counters,
    error: string | null,
  ) {
    await this.deps.db.db.ingestRun.update({
      where: { id: runId },
      data: { status, error, finishedAt: this.now(), ...counters },
    });
  }

  private async processPage(
    runId: string,
    page: readonly TedNotice[],
    totals: Counters,
  ): Promise<Counters> {
    const { candidates, rejected } = this.normalizePage(page);
    const classified = await this.classify(candidates);
    return this.deps.db.transaction(
      async (tx) => {
        const queued = await enqueueOutbox(
          tx,
          classified
            .filter((item) => item.kind !== 'unchanged')
            .map((item) => this.entry(runId, item.candidate)),
        );
        const kinds = classified.map((item) => {
          const key = upsertNoticeJobKey(
            item.candidate.notice.publicationNumber,
            item.candidate.hash,
          );
          return item.kind === 'unchanged' || !queued.has(key) ? 'unchanged' : item.kind;
        });
        for (const failure of rejected) {
          await recordFailure(tx, {
            runId,
            publicationNumber: failure.publicationNumber,
            stage: 'normalize',
            error: failure.error,
          });
        }
        const delta: Counters = {
          fetched: page.length,
          createdNew: kinds.filter((kind) => kind === 'new').length,
          versioned: kinds.filter((kind) => kind === 'versioned').length,
          unchanged: kinds.filter((kind) => kind === 'unchanged').length,
          failed: rejected.length,
        };
        const next = addCounters(totals, delta);
        await tx.ingestRun.update({ where: { id: runId }, data: { ...next } });
        return next;
      },
      { timeoutMs: PAGE_TRANSACTION_TIMEOUT_MS },
    );
  }

  private normalizePage(page: readonly TedNotice[]) {
    const candidates: Candidate[] = [];
    const rejected: Array<{ publicationNumber: string | null; error: string }> = [];
    for (const raw of page) {
      try {
        const notice = normalizeNotice(raw);
        candidates.push({ notice, hash: contentHash(notice), raw });
      } catch (error) {
        const fallback =
          typeof raw['publication-number'] === 'string' ? raw['publication-number'] : null;
        const publicationNumber =
          error instanceof NormalizationError ? (error.publicationNumber ?? fallback) : fallback;
        rejected.push({ publicationNumber, error: messageOf(error) });
      }
    }
    return { candidates, rejected };
  }

  private async classify(candidates: readonly Candidate[]): Promise<Classified[]> {
    if (candidates.length === 0) return [];
    const known = await this.deps.db.db.tender.findMany({
      where: {
        tedPublicationNumber: {
          in: candidates.map((candidate) => candidate.notice.publicationNumber),
        },
      },
      select: {
        tedPublicationNumber: true,
        tenderVersions: { where: { isCurrent: true }, select: { contentHash: true } },
      },
    });
    const currentHash = new Map(
      known.map((tender) => [
        tender.tedPublicationNumber,
        tender.tenderVersions[0]?.contentHash ?? null,
      ]),
    );
    return candidates.map((candidate) => {
      const number = candidate.notice.publicationNumber;
      if (!currentHash.has(number)) return { candidate, kind: 'new' };
      return {
        candidate,
        kind: currentHash.get(number) === candidate.hash ? 'unchanged' : 'versioned',
      };
    });
  }

  private entry(runId: string, candidate: Candidate): OutboxEntry {
    return {
      queue: 'ingest',
      jobName: 'ingest.upsert-notice',
      payload: {
        jobKey: upsertNoticeJobKey(candidate.notice.publicationNumber, candidate.hash),
        runId,
        contentHash: candidate.hash,
        fetchedAt: new Date().toISOString(),
        notice: candidate.notice,
        raw: candidate.raw,
      },
    };
  }
}
