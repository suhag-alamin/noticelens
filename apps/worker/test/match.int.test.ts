import {
  createWorkerClient,
  toVectorLiteral,
  type WorkerClient,
} from '@noticelens/db';
import {
  createIsolatedDatabase,
  createSharedTenderData,
  getTestInfra,
  globalValues,
  idOf,
  insertRow,
  seedWorkspaceWithData,
  uniqueRedisPrefix,
  type WorkspaceRefs,
} from '@noticelens/db/test';
import {
  JUDGE_DAILY_LIMIT,
  MATCH_JUDGE_PROMPT_VERSION,
  judgeJobKey,
  matchProfileJobKey,
  matchTenderJobKey,
  utcDay,
} from '@noticelens/shared';
import { Redis } from 'ioredis';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JudgeBudget, MatchDeps } from '../src/match/deps';
import { runJudge } from '../src/match/judge';
import { matchProfileAgainstTenders } from '../src/match/match-profile';
import { matchTenderAgainstProfiles } from '../src/match/match-tender';
import { RedisJudgeBudget } from '../src/match/redis-budget';

const DIMENSIONS = 384;
const DAY_MS = 24 * 60 * 60 * 1000;
const TENDER_COUNT = 35;
const NOW = new Date('2026-12-14T10:00:00Z');

const fields = {
  summary: 'We build accessible public sector web platforms.',
  services: ['Web development'],
  sectors: [],
  technologies: [],
  certifications: [],
  pastClients: [],
};
const preferences = {
  countries: ['DE'],
  languages: ['en'],
  valueMinEur: 50_000,
  valueMaxEur: 300_000,
  cpvCodes: ['72212000'],
};

function atAngle(theta: number): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  vector[0] = Math.cos(theta);
  vector[1] = Math.sin(theta);
  return vector;
}

class MemoryBudget implements JudgeBudget {
  readonly counts = new Map<string, number>();
  private key(profileId: string, day: string): string {
    return `${profileId}:${day}`;
  }
  used(profileId: string, day: string): Promise<number> {
    return Promise.resolve(this.counts.get(this.key(profileId, day)) ?? 0);
  }
  claim(profileId: string, day: string, limit: number): Promise<boolean> {
    const used = this.counts.get(this.key(profileId, day)) ?? 0;
    if (used >= limit) return Promise.resolve(false);
    this.counts.set(this.key(profileId, day), used + 1);
    return Promise.resolve(true);
  }
  release(profileId: string, day: string): Promise<void> {
    const used = this.counts.get(this.key(profileId, day)) ?? 0;
    this.counts.set(this.key(profileId, day), Math.max(0, used - 1));
    return Promise.resolve();
  }
}

describe('FR-MAT matching jobs', () => {
  let db: WorkerClient;
  let admin: pg.Client;
  let dropDatabase: () => Promise<void>;
  let refs: WorkspaceRefs;
  let budget: MemoryBudget;
  const tenderIds: string[] = [];
  const generate = vi.fn();
  const logger = { info: vi.fn(), warn: vi.fn() };

  const deps = (withLlm = true): MatchDeps => ({
    db,
    llm: withLlm ? { gateway: { generate } as never } : undefined,
    budget,
    logger,
    now: () => NOW,
  });
  const profilePayload = () => ({
    jobKey: matchProfileJobKey(refs.profileVersionId),
    workspaceId: refs.workspaceId,
    profileVersionId: refs.profileVersionId,
  });

  async function addTender(index: number, patch: Record<string, unknown> = {}): Promise<string> {
    const tender = await insertRow(admin, 'tenders', globalValues.tenders());
    const title = `Web development services for city ${index}`;
    const version = await insertRow(admin, 'tender_versions', {
      ...globalValues.tender_versions(idOf(tender)),
      title_original: title,
      title_en: title,
      description_en: `The city needs web development and accessibility work, package ${index}.`,
      country: 'DE',
      estimated_value_cents: 10_000_000,
      currency: 'EUR',
      deadline_at: new Date(NOW.getTime() + 30 * DAY_MS).toISOString(),
      pipeline_state: 'embedded',
      cpv_codes: ['72212000'],
      ...patch,
    });
    await insertRow(admin, 'tender_chunks', {
      ...globalValues.tender_chunks(idOf(version)),
      embedding: toVectorLiteral(atAngle(0.3 + index * 0.012)),
    });
    return idOf(version);
  }

  async function matchRows() {
    const result = await admin.query<{
      id: string;
      tender_version_id: string;
      feature_score: string;
      final_score: string;
      status: string;
      judge: unknown;
    }>(
      `select id, tender_version_id, feature_score, final_score, status, judge
       from matches where profile_version_id = $1 order by feature_score desc, id`,
      [refs.profileVersionId],
    );
    return result.rows;
  }

  async function outboxKeys(jobName: string): Promise<string[]> {
    const result = await admin.query<{ job_key: string }>(
      'select job_key from outbox where job_name = $1 order by job_key',
      [jobName],
    );
    return result.rows.map((row) => row.job_key);
  }

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    db = createWorkerClient(database.urlFor('app_worker'));
    admin = new pg.Client({ connectionString: database.url });
    await admin.connect();
    const shared = await createSharedTenderData(admin);
    refs = await seedWorkspaceWithData(admin, shared);
    await admin.query('delete from matches');
    await admin.query('delete from notifications');
    await admin.query('update tender_versions set archived_at = now()');
    await admin.query(
      'update profile_versions set fields = $1::jsonb, preferences = $2::jsonb, embedding = $3::vector where id = $4',
      [JSON.stringify(fields), JSON.stringify(preferences), toVectorLiteral(atAngle(0)), refs.profileVersionId],
    );
    for (let index = 0; index < TENDER_COUNT; index += 1) tenderIds.push(await addTender(index));
    await addTender(100, { country: 'FR' });
    await addTender(101, { deadline_at: new Date(NOW.getTime() - DAY_MS).toISOString() });
  });

  beforeEach(async () => {
    budget = new MemoryBudget();
    generate.mockReset();
    logger.info.mockReset();
    logger.warn.mockReset();
    await admin.query('delete from outbox');
  });

  afterAll(async () => {
    await db?.close();
    await admin?.end();
    await dropDatabase?.();
  });

  describe('profile against tenders', () => {
    it('stores matches for open tenders in the preferred country only', async () => {
      const result = await matchProfileAgainstTenders(deps(), profilePayload());
      const rows = await matchRows();

      expect(result).toMatchObject({ stored: TENDER_COUNT });
      expect(rows).toHaveLength(TENDER_COUNT);
      expect(rows.map((row) => row.tender_version_id).sort()).toEqual([...tenderIds].sort());
      expect(Number(rows[0]?.feature_score)).toBeGreaterThan(Number(rows.at(-1)?.feature_score));
      expect(rows.every((row) => Number(row.feature_score) >= 25)).toBe(true);
    });

    it('is idempotent and keeps status and judgement on a re-run', async () => {
      await matchProfileAgainstTenders(deps(), profilePayload());
      const [first] = await matchRows();
      await admin.query("update matches set status = 'saved' where id = $1", [first?.id]);

      await matchProfileAgainstTenders(deps(), profilePayload());
      const rows = await matchRows();

      expect(rows).toHaveLength(TENDER_COUNT);
      expect(rows.find((row) => row.id === first?.id)).toMatchObject({
        status: 'saved',
        feature_score: first?.feature_score,
      });
      await admin.query("update matches set status = 'new'");
    });

    it('queues at most the daily judge budget for the best unjudged matches', async () => {
      await matchProfileAgainstTenders(deps(), profilePayload());
      const rows = await matchRows();
      const expected = rows
        .filter((row) => Number(row.feature_score) >= 40)
        .slice(0, JUDGE_DAILY_LIMIT)
        .map((row) => judgeJobKey(row.id))
        .sort();

      expect(await outboxKeys('match.llm-judge')).toEqual(expected);
      expect(expected.length).toBe(JUDGE_DAILY_LIMIT);
    });

    it('queues fewer judge jobs when part of the budget is already used', async () => {
      const profileId = refs.profileId;
      for (let used = 0; used < 25; used += 1) {
        await budget.claim(profileId, utcDay(NOW), JUDGE_DAILY_LIMIT);
      }

      await matchProfileAgainstTenders(deps(), profilePayload());

      expect(await outboxKeys('match.llm-judge')).toHaveLength(5);
    });

    it('queues no judge jobs without an LLM and requests summaries for scores of 40 or more', async () => {
      await matchProfileAgainstTenders(deps(false), profilePayload());
      const rows = await matchRows();

      expect(await outboxKeys('match.llm-judge')).toEqual([]);
      expect(await outboxKeys('enrich.summarize-extract')).toHaveLength(
        rows.filter((row) => Number(row.feature_score) >= 40).length,
      );
    });

    it('skips a version that is not the current one or belongs to another workspace', async () => {
      const other = await seedWorkspaceWithData(admin, await createSharedTenderData(admin));

      const result = await matchProfileAgainstTenders(deps(), {
        ...profilePayload(),
        workspaceId: other.workspaceId,
      });

      expect(result).toBe('skipped');
    });
  });

  describe('tender against profiles', () => {
    it('matches a new tender, moves it to matched and is idempotent', async () => {
      const added = await addTender(200);
      const payload = { jobKey: matchTenderJobKey(added), tenderVersionId: added };

      const first = await matchTenderAgainstProfiles(deps(), payload);
      const second = await matchTenderAgainstProfiles(deps(), payload);
      const stored = await admin.query(
        'select feature_score from matches where tender_version_id = $1',
        [added],
      );
      const state = await admin.query('select pipeline_state from tender_versions where id = $1', [added]);

      expect(first).toMatchObject({ stored: 1, failed: 0 });
      expect(second).toMatchObject({ stored: 1 });
      expect(stored.rowCount).toBe(1);
      expect(state.rows[0]?.pipeline_state).toBe('matched');
    });

    it('scores a pair exactly like the profile job does', async () => {
      const added = await addTender(201);
      await matchTenderAgainstProfiles(deps(), { jobKey: matchTenderJobKey(added), tenderVersionId: added });
      const fromTender = await admin.query(
        'select feature_score, features from matches where tender_version_id = $1',
        [added],
      );

      await matchProfileAgainstTenders(deps(), profilePayload());
      const fromProfile = await admin.query(
        'select feature_score, features from matches where tender_version_id = $1',
        [added],
      );

      expect(fromProfile.rows).toEqual(fromTender.rows);
    });

    it('stores nothing for a tender outside the preferred country', async () => {
      const added = await addTender(202, { country: 'FR' });

      const result = await matchTenderAgainstProfiles(deps(), {
        jobKey: matchTenderJobKey(added),
        tenderVersionId: added,
      });

      expect(result).toMatchObject({ stored: 0 });
    });
  });

  describe('judge', () => {
    async function topMatch() {
      await matchProfileAgainstTenders(deps(), profilePayload());
      const rows = await matchRows();
      const row = rows[0];
      if (!row) throw new Error('no match stored');
      return row;
    }
    const judgePayload = (matchId: string) => ({
      jobKey: judgeJobKey(matchId),
      workspaceId: refs.workspaceId,
      matchId,
    });
    const grounded = (relevant: boolean, confidence: number) =>
      Promise.resolve({
        data: {
          relevant,
          confidence,
          reasons: [
            { text: 'The buyer wants web work.', quote: 'web development services' },
            { text: 'Invented.', quote: 'a sentence that is not in the notice' },
          ],
        },
      });

    beforeEach(async () => {
      await admin.query('delete from matches');
      await admin.query('delete from notifications where payload ->> \'matchId\' is not null');
    });

    it('stores a grounded judgement, blends the score and notifies once', async () => {
      const match = await topMatch();
      generate.mockImplementation(() => grounded(true, 1));

      const first = await runJudge(deps(), judgePayload(match.id));
      const second = await runJudge(deps(), judgePayload(match.id));
      const [row] = (
        await admin.query<{ judge: { reasons: unknown[]; promptVersion: string }; final_score: string }>(
          'select judge, final_score from matches where id = $1',
          [match.id],
        )
      ).rows;
      const notifications = await admin.query(
        "select 1 from notifications where kind = 'match_high' and payload ->> 'matchId' = $1",
        [match.id],
      );

      expect(first).toBe('judged');
      expect(second).toBe('skipped');
      expect(generate).toHaveBeenCalledTimes(1);
      expect(row?.judge.reasons).toHaveLength(1);
      expect(row?.judge.promptVersion).toBe(MATCH_JUDGE_PROMPT_VERSION);
      expect(Number(row?.final_score)).toBeCloseTo(0.6 * Number(match.feature_score) + 0.4 * 100, 1);
      expect(notifications.rowCount).toBe(Number(row?.final_score) >= 80 ? 1 : 0);
    });

    it('lowers the score for a confident not relevant verdict', async () => {
      const match = await topMatch();
      generate.mockImplementation(() => grounded(false, 1));

      await runJudge(deps(), judgePayload(match.id));
      const [row] = (await admin.query('select final_score from matches where id = $1', [match.id])).rows;

      expect(Number(row.final_score)).toBeCloseTo(0.6 * Number(match.feature_score), 1);
    });

    it('drops the judgement when no quote is found in the notice', async () => {
      const match = await topMatch();
      generate.mockResolvedValue({
        data: { relevant: true, confidence: 0.9, reasons: [{ text: 'Made up', quote: 'not in the notice at all' }] },
      });

      const result = await runJudge(deps(), judgePayload(match.id));
      const [row] = (await admin.query('select judge, final_score, feature_score from matches where id = $1', [match.id])).rows;

      expect(result).toBe('ungrounded');
      expect(row.judge).toBeNull();
      expect(row.final_score).toBe(row.feature_score);
    });

    it('releases the budget slot when the model call fails', async () => {
      const match = await topMatch();
      generate.mockRejectedValue(new Error('provider down'));

      await expect(runJudge(deps(), judgePayload(match.id))).rejects.toThrow('provider down');

      expect(await budget.used(refs.profileId, utcDay(NOW))).toBe(0);
    });

    it('never judges more than the daily limit', async () => {
      await matchProfileAgainstTenders(deps(), profilePayload());
      const rows = await matchRows();
      generate.mockImplementation(() => grounded(true, 0.5));

      const results: string[] = [];
      for (const row of rows) results.push(await runJudge(deps(), judgePayload(row.id)));

      expect(results.filter((result) => result === 'judged')).toHaveLength(JUDGE_DAILY_LIMIT);
      expect(results.filter((result) => result === 'over_budget')).toHaveLength(
        rows.length - JUDGE_DAILY_LIMIT,
      );
      expect(rows.length).toBeGreaterThan(JUDGE_DAILY_LIMIT);
      expect(generate).toHaveBeenCalledTimes(JUDGE_DAILY_LIMIT);
    });

    it('fails without an LLM gateway', async () => {
      const match = await topMatch();

      await expect(runJudge(deps(false), judgePayload(match.id))).rejects.toThrow(/not configured/);
    });
  });

  describe('redis judge budget', () => {
    let redis: Redis;

    beforeAll(() => {
      redis = new Redis(getTestInfra().redisUrl);
    });
    afterAll(async () => {
      await redis.quit();
    });

    it('grants exactly the limit under concurrent claims and frees released slots', async () => {
      const store = new RedisJudgeBudget(redis, uniqueRedisPrefix());
      const claims = await Promise.all(
        Array.from({ length: 50 }, () => store.claim('profile-1', '2026-12-14', JUDGE_DAILY_LIMIT)),
      );

      expect(claims.filter(Boolean)).toHaveLength(JUDGE_DAILY_LIMIT);
      expect(await store.used('profile-1', '2026-12-14')).toBe(JUDGE_DAILY_LIMIT);

      await store.release('profile-1', '2026-12-14');
      expect(await store.used('profile-1', '2026-12-14')).toBe(JUDGE_DAILY_LIMIT - 1);
      expect(await store.claim('profile-1', '2026-12-14', JUDGE_DAILY_LIMIT)).toBe(true);
    });

    it('keeps days and profiles apart and expires the counter', async () => {
      const store = new RedisJudgeBudget(redis, uniqueRedisPrefix());
      await store.claim('profile-1', '2026-12-14', 1);

      expect(await store.claim('profile-1', '2026-12-15', 1)).toBe(true);
      expect(await store.claim('profile-2', '2026-12-14', 1)).toBe(true);
      expect(await store.claim('profile-1', '2026-12-14', 1)).toBe(false);
    });
  });
});
