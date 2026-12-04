import { getTestInfra } from '@noticelens/db/test';
import { retryFailureJobKey } from '@noticelens/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
  totpFromUri,
} from './helpers/auth-harness';

interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

const BASE = '/api/v1/admin/ingest';
const DAY_MS = 24 * 60 * 60 * 1000;
const isoDaysAgo = (days: number): string => new Date(Date.now() - days * DAY_MS).toISOString();
const dayStringDaysAgo = (days: number): string => isoDaysAgo(days).slice(0, 10);

describe('admin ingestion endpoints', () => {
  let harness: AuthHarness;
  let admin: RegisteredUser;
  let member: RegisteredUser;
  let redis: Redis;
  let queue: Queue;
  let openFailureId: string;
  let deadFailureId: string;
  let resolvedFailureId: string;
  let laterStageFailureId: string;

  beforeAll(async () => {
    harness = await bootAuthApp();
    admin = await registerVerified(harness);
    member = await registerVerified(harness);
    await harness.admin.query('update users set is_platform_admin = true where id = $1', [
      admin.userId,
    ]);
    const enabled = await admin.client.send('POST', '/api/auth/two-factor/enable', {
      body: { password: admin.password },
    });
    const { totpURI } = enabled.body as { totpURI: string };
    await admin.client.send('POST', '/api/auth/two-factor/verify-totp', {
      body: { code: totpFromUri(totpURI) },
    });

    await harness.admin.query(
      `insert into ingest_sources (code, scope, last_success_published_at) values ('ted', $1::jsonb, $2)`,
      [JSON.stringify({ cpvPrefixes: ['72'], countries: ['DE', 'AT'] }), isoDaysAgo(0)],
    );
    for (let index = 0; index < 5; index += 1) {
      const started = isoDaysAgo(5 - index);
      await harness.admin.query(
        `insert into ingest_runs (source_code, kind, window_from, window_to, status, fetched, created_new, versioned, unchanged, failed, started_at, finished_at, error)
         values ('ted', $1, $2, $3, $4::run_status, 10, 4, 1, 5, $5, $2, $6, $7)`,
        [
          index === 4 ? 'backfill' : 'scheduled',
          started,
          started,
          index === 3 ? 'failed' : 'succeeded',
          index === 3 ? 2 : 0,
          new Date(Date.parse(started) + 90_000).toISOString(),
          index === 3 ? 'TED responded with 500' : null,
        ],
      );
    }
    const insertFailure = async (
      stage: string,
      attempts: number,
      dead: boolean,
      resolved: boolean,
      number: string,
    ) => {
      const row = await harness.admin.query<{ id: string }>(
        `insert into ingest_failures (publication_number, stage, error, attempts, dead_lettered, resolved_at)
         values ($1, $2, 'boom', $3, $4, $5) returning id`,
        [number, stage, attempts, dead, resolved ? isoDaysAgo(0) : null],
      );
      return row.rows[0]?.id ?? '';
    };
    openFailureId = await insertFailure('normalize', 2, false, false, '100001-2026');
    deadFailureId = await insertFailure('upsert', 5, true, false, '100002-2026');
    resolvedFailureId = await insertFailure('fetch', 1, false, true, '100003-2026');
    laterStageFailureId = await insertFailure('embed', 1, false, false, '100004-2026');

    redis = new Redis(getTestInfra().redisUrl, { maxRetriesPerRequest: null });
    queue = new Queue('ingest', { connection: redis, prefix: harness.env.QUEUE_PREFIX });
  });

  afterAll(async () => {
    await queue.close();
    redis.disconnect();
    await harness.close();
  });

  describe('access control', () => {
    it.each([
      ['GET', `${BASE}/runs`],
      ['GET', `${BASE}/failures`],
      ['GET', `${BASE}/health`],
      ['GET', `${BASE}/pipeline`],
      ['POST', `${BASE}/backfill`],
    ] as const)('rejects anonymous %s %s', async (method, url) => {
      const res = await harness.client().send(method, url, { body: {} });

      expect(res.status).toBe(401);
    });

    it.each([
      ['GET', `${BASE}/runs`],
      ['GET', `${BASE}/failures`],
      ['GET', `${BASE}/health`],
      ['GET', `${BASE}/pipeline`],
      ['POST', `${BASE}/backfill`],
    ] as const)('rejects a member who is not a platform admin for %s %s', async (method, url) => {
      const res = await member.client.send(method, url, {
        body: { from: dayStringDaysAgo(2), to: dayStringDaysAgo(1) },
      });

      expect(res.status).toBe(403);
    });
  });

  describe('GET /runs', () => {
    it('lists runs newest first with counts and duration', async () => {
      const res = await admin.client.send('GET', `${BASE}/runs`);

      const page = res.body as Page<Record<string, unknown>>;
      expect(res.status).toBe(200);
      expect(page.items).toHaveLength(5);
      expect(page.items[0]).toMatchObject({
        kind: 'backfill',
        status: 'succeeded',
        fetched: 10,
        createdNew: 4,
        versioned: 1,
        unchanged: 5,
        failed: 0,
        durationMs: 90_000,
        error: null,
      });
      expect(page.items.find((item) => item['status'] === 'failed')).toMatchObject({
        failed: 2,
        error: 'TED responded with 500',
      });
    });

    it('pages with a cursor', async () => {
      const first = (await admin.client.send('GET', `${BASE}/runs?limit=2`)).body as Page<{
        id: string;
      }>;
      const second = (
        await admin.client.send('GET', `${BASE}/runs?limit=2&cursor=${first.nextCursor}`)
      ).body as Page<{ id: string }>;

      expect(first.items).toHaveLength(2);
      expect(first.nextCursor).toBe(first.items[1]?.id);
      expect(second.items).toHaveLength(2);
      expect(second.items.some((item) => first.items.some((seen) => seen.id === item.id))).toBe(
        false,
      );
    });

    it('rejects an invalid limit', async () => {
      expect((await admin.client.send('GET', `${BASE}/runs?limit=1000`)).status).toBe(422);
    });
  });

  describe('GET /failures', () => {
    const numbers = async (query: string) =>
      (
        (await admin.client.send('GET', `${BASE}/failures${query}`)).body as Page<{
          publicationNumber: string;
        }>
      ).items
        .map((item) => item.publicationNumber)
        .sort();

    it('lists open failures by default and hides resolved ones', async () => {
      expect(await numbers('')).toEqual(['100001-2026', '100002-2026', '100004-2026']);
    });

    it('filters dead lettered and resolved failures', async () => {
      expect(await numbers('?state=dead_lettered')).toEqual(['100002-2026']);
      expect(await numbers('?state=resolved')).toEqual(['100003-2026']);
    });

    it('returns the failure fields the admin page needs', async () => {
      const res = await admin.client.send('GET', `${BASE}/failures?state=dead_lettered`);

      expect((res.body as Page<unknown>).items[0]).toMatchObject({
        id: deadFailureId,
        stage: 'upsert',
        error: 'boom',
        attempts: 5,
        deadLettered: true,
        resolvedAt: null,
      });
    });

    it('rejects an unknown state', async () => {
      expect((await admin.client.send('GET', `${BASE}/failures?state=weird`)).status).toBe(422);
    });
  });

  describe('GET /health', () => {
    it('summarizes the source, last run and failures', async () => {
      const res = await admin.client.send('GET', `${BASE}/health`);

      const body = res.body as {
        lastRun: unknown;
        lastSuccessAt: string;
        nextRunAt: string;
      } & Record<string, unknown>;
      expect(res.status).toBe(200);
      expect(body).toMatchObject({
        enabled: true,
        scope: { cpvPrefixes: ['72'], countries: ['DE', 'AT'] },
        openFailures: 3,
        deadLettered: 1,
      });
      expect(body.lastRun).toMatchObject({ status: 'succeeded' });
      expect(new Date(body.lastSuccessAt).getTime()).toBeGreaterThan(Date.now() - DAY_MS);
      const next = new Date(body.nextRunAt);
      expect(next.getUTCMinutes()).toBe(7);
      expect(next.getTime()).toBeGreaterThan(Date.now());
      expect(next.getTime()).toBeLessThanOrEqual(Date.now() + 60 * 60 * 1000);
    });
  });

  describe('GET /pipeline', () => {
    it('counts current versions by pipeline state and those with a summary', async () => {
      const buyer = await harness.admin.query(
        `insert into buyers (country, name, normalized_name) values ('DE', 'Pipeline Buyer', 'pipeline buyer') returning id`,
      );
      const buyerId = (buyer.rows[0] as { id: string }).id;
      const seeds = [
        { state: 'fetched', summary: null, current: true },
        { state: 'fetched', summary: null, current: true },
        { state: 'embedded', summary: null, current: true },
        { state: 'matched', summary: { whatTheyWant: 'x' }, current: true },
        { state: 'failed', summary: null, current: true },
        { state: 'embedded', summary: null, current: false },
      ];
      for (const [index, seed] of seeds.entries()) {
        const tender = await harness.admin.query(
          `insert into tenders (ted_publication_number, buyer_id) values ($1, $2) returning id`,
          [`pipeline-${index}-2026`, buyerId],
        );
        await harness.admin.query(
          `insert into tender_versions (tender_id, content_hash, raw, title_original, published_at, ted_url, pipeline_state, summary, is_current)
           values ($1, $2, '{}', 'Pipeline tender', now(), 'https://ted.europa.eu/notice/1', $3::pipeline_state, $4::jsonb, $5)`,
          [
            (tender.rows[0] as { id: string }).id,
            `pipeline-hash-${index}`,
            seed.state,
            seed.summary === null ? null : JSON.stringify(seed.summary),
            seed.current,
          ],
        );
      }

      const res = await admin.client.send('GET', `${BASE}/pipeline`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        fetched: 2,
        translated: 0,
        embedded: 1,
        summarized: 0,
        matched: 1,
        failed: 1,
        withSummary: 1,
      });
    });
  });

  describe('POST /failures/:id/retry', () => {
    it('queues a retry job keyed by failure and attempts', async () => {
      const res = await admin.client.send('POST', `${BASE}/failures/${openFailureId}/retry`);

      const jobKey = retryFailureJobKey(openFailureId, 2);
      const job = await queue.getJob(jobKey);
      expect(res.status).toBe(202);
      expect(job?.name).toBe('ingest.retry-failure');
      expect(job?.data).toEqual({ jobKey, failureId: openFailureId });
    });

    it('is idempotent for a double click', async () => {
      await admin.client.send('POST', `${BASE}/failures/${deadFailureId}/retry`);
      await admin.client.send('POST', `${BASE}/failures/${deadFailureId}/retry`);

      const jobs = await queue.getJobs(
        ['waiting', 'delayed', 'active', 'completed', 'failed'],
        0,
        100,
      );
      expect(jobs.filter((job) => job.id === retryFailureJobKey(deadFailureId, 5))).toHaveLength(1);
    });

    it('returns 404 for an unknown failure and 422 for a malformed id', async () => {
      expect(
        (
          await admin.client.send(
            'POST',
            `${BASE}/failures/0198a1d2-7c11-7b57-9a4e-0a5d5b6d7c10/retry`,
          )
        ).status,
      ).toBe(404);
      expect((await admin.client.send('POST', `${BASE}/failures/not-a-uuid/retry`)).status).toBe(
        422,
      );
    });

    it('returns 409 for a resolved failure', async () => {
      expect(
        (await admin.client.send('POST', `${BASE}/failures/${resolvedFailureId}/retry`)).status,
      ).toBe(409);
    });

    it('returns 422 for a stage that cannot be retried here', async () => {
      expect(
        (await admin.client.send('POST', `${BASE}/failures/${laterStageFailureId}/retry`)).status,
      ).toBe(422);
    });
  });

  describe('POST /backfill', () => {
    it('queues one backfill job for the range and reports the number of days', async () => {
      const from = dayStringDaysAgo(6);
      const to = dayStringDaysAgo(4);

      const res = await admin.client.send('POST', `${BASE}/backfill`, { body: { from, to } });

      const jobKey = `ingest.backfill.${from.replaceAll('-', '')}.${to.replaceAll('-', '')}`;
      const job = await queue.getJob(jobKey);
      expect(res.status).toBe(202);
      expect(res.body).toEqual({ jobKey, days: 3 });
      expect(job?.name).toBe('ingest.backfill');
      expect(job?.data).toEqual({ jobKey, from, to });
    });

    it('does not queue the same range twice', async () => {
      const body = { from: dayStringDaysAgo(9), to: dayStringDaysAgo(8) };

      await admin.client.send('POST', `${BASE}/backfill`, { body });
      await admin.client.send('POST', `${BASE}/backfill`, { body });

      const jobs = await queue.getJobs(
        ['waiting', 'delayed', 'active', 'completed', 'failed'],
        0,
        100,
      );
      expect(
        jobs.filter((job) => job.name === 'ingest.backfill' && job.data.from === body.from),
      ).toHaveLength(1);
    });

    it.each([
      ['a reversed range', () => ({ from: dayStringDaysAgo(1), to: dayStringDaysAgo(3) })],
      ['a range over 30 days', () => ({ from: dayStringDaysAgo(60), to: dayStringDaysAgo(1) })],
      ['a future end date', () => ({ from: dayStringDaysAgo(1), to: dayStringDaysAgo(-3) })],
      ['a malformed date', () => ({ from: 'yesterday', to: dayStringDaysAgo(1) })],
      ['a missing field', () => ({ from: dayStringDaysAgo(1) })],
    ])('rejects %s', async (_label, body) => {
      const res = await admin.client.send('POST', `${BASE}/backfill`, { body: body() });

      expect(res.status).toBe(422);
    });
  });
});
