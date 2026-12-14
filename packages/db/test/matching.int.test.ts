import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EMBEDDING_DIMENSIONS,
  buildKeywordTsQuery,
  createTenantClient,
  createWorkerClient,
  findMatchCandidates,
  findMatchInputs,
  notifyHighMatches,
  setSearchTuning,
  toVectorLiteral,
  upsertMatches,
  type MatchCandidatesInput,
  type WorkerClient,
} from '../src';
import { type AppRole, createIsolatedDatabase } from './index';
import {
  type SharedRefs,
  type WorkspaceRefs,
  createSharedTenderData,
  globalValues,
  idOf,
  insertRow,
  seedWorkspaceWithData,
} from './factories';

const DAY_MS = 24 * 60 * 60 * 1000;
const FILTER = { countries: ['DE', 'AT'], minValueCents: 5_000_000, maxValueCents: 60_000_000 };
const LIMITS = { vectorLimit: 200, keywordLimit: 200, candidateCap: 400, rrfK: 60 };
const OPTIONS = { weightsVersion: 'mw-test', featureShare: 0.6 };

function atAngle(theta: number): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  vector[0] = Math.cos(theta);
  vector[1] = Math.sin(theta);
  return vector;
}

interface TenderSpec {
  key: string;
  theta: number;
  country?: string;
  valueCents?: number | null;
  currency?: string | null;
  deadlineDays?: number;
  archived?: boolean;
  current?: boolean;
  state?: string;
  title?: string;
}

describe('matching queries and store', () => {
  let drop: () => Promise<void>;
  let urlFor: (role: AppRole) => string;
  let admin: pg.Client;
  let workspaceA: WorkspaceRefs;
  let workspaceB: WorkspaceRefs;
  let worker: WorkerClient;
  let shared: SharedRefs;
  const ids = new Map<string, string>();

  async function addTender(spec: TenderSpec): Promise<void> {
    const tender = await insertRow(admin, 'tenders', globalValues.tenders());
    const days = spec.deadlineDays ?? 30;
    const version = await insertRow(admin, 'tender_versions', {
      ...globalValues.tender_versions(idOf(tender)),
      title_original: spec.title ?? `Generic notice ${spec.key}`,
      title_en: spec.title ?? `Generic notice ${spec.key}`,
      country: spec.country ?? 'DE',
      estimated_value_cents: spec.valueCents === undefined ? 10_000_000 : spec.valueCents,
      currency: spec.currency === undefined ? 'EUR' : spec.currency,
      deadline_at: new Date(Date.now() + days * DAY_MS).toISOString(),
      archived_at: spec.archived ? new Date().toISOString() : null,
      is_current: spec.current ?? true,
      pipeline_state: spec.state ?? 'embedded',
      cpv_codes: ['72212000'],
    });
    await insertRow(admin, 'tender_chunks', {
      ...globalValues.tender_chunks(idOf(version)),
      embedding: toVectorLiteral(atAngle(spec.theta)),
    });
    ids.set(spec.key, idOf(version));
  }

  function candidates(patch: Partial<MatchCandidatesInput> = {}) {
    return worker.transaction(async (tx) => {
      await setSearchTuning(tx, { efSearch: 100 });
      return findMatchCandidates(tx, {
        embedding: atAngle(0),
        tsQuery: '',
        ...FILTER,
        ...LIMITS,
        ...patch,
      });
    });
  }

  function keyOf(id: string): string {
    return [...ids.entries()].find(([, value]) => value === id)?.[0] ?? id;
  }

  beforeAll(async () => {
    const db = await createIsolatedDatabase();
    drop = db.drop;
    urlFor = db.urlFor;
    admin = new pg.Client({ connectionString: db.url });
    await admin.connect();
    shared = await createSharedTenderData(admin);
    workspaceA = await seedWorkspaceWithData(admin, shared);
    workspaceB = await seedWorkspaceWithData(admin, shared);
    worker = createWorkerClient(db.urlFor('app_worker'));

    await admin.query('update tender_versions set archived_at = now() where id = $1', [shared.tenderVersionId]);
    await addTender({ key: 'near', theta: 0.1 });
    await addTender({ key: 'mid', theta: 0.5 });
    await addTender({ key: 'far', theta: 1.0 });
    await addTender({ key: 'unknownValue', theta: 1.2, valueCents: null });
    await addTender({ key: 'foreignCurrency', theta: 1.25, valueCents: 999_999_999_999, currency: 'PLN' });
    await addTender({ key: 'austria', theta: 0.3, country: 'AT' });
    await addTender({ key: 'france', theta: 0.05, country: 'FR' });
    await addTender({ key: 'expired', theta: 0.06, deadlineDays: -2 });
    await addTender({ key: 'archived', theta: 0.07, archived: true });
    await addTender({ key: 'superseded', theta: 0.08, current: false });
    await addTender({ key: 'notEmbedded', theta: 0.09, state: 'fetched' });
    await addTender({ key: 'tooBig', theta: 0.02, valueCents: 900_000_000_000 });
    await addTender({ key: 'tooSmall', theta: 0.03, valueCents: 100 });
    await addTender({
      key: 'keywordOnly',
      theta: 1.5,
      title: 'Accessibility audit for municipal websites',
    });
  });

  afterAll(async () => {
    await worker?.close();
    await admin?.end();
    await drop?.();
  });

  describe('candidate query', () => {
    it('returns open tenders in vector order and applies every filter', async () => {
      const rows = await candidates();

      expect(rows.map((row) => keyOf(row.tenderVersionId))).toEqual([
        'near',
        'austria',
        'mid',
        'far',
        'unknownValue',
        'foreignCurrency',
        'keywordOnly',
      ]);
    });

    it('computes the exact best chunk similarity for every candidate', async () => {
      const rows = await candidates();
      const near = rows.find((row) => row.tenderVersionId === ids.get('near'));

      expect(near?.similarity).toBeCloseTo(Math.cos(0.1), 4);
      expect(near?.cpvCodes).toEqual(['72212000']);
      expect(near?.valueCents).toBe(10_000_000);
      expect(rows.every((row) => row.similarity !== null)).toBe(true);
    });

    it('finds a keyword only tender the vector branch missed and fills its similarity', async () => {
      const rows = await candidates({
        tsQuery: buildKeywordTsQuery(['accessibility audit']),
        vectorLimit: 3,
      });
      const hit = rows.find((row) => row.tenderVersionId === ids.get('keywordOnly'));

      expect(rows.map((row) => keyOf(row.tenderVersionId))).toContain('keywordOnly');
      expect(hit?.similarity).toBeCloseTo(Math.cos(1.5), 4);
      expect(hit?.keywordRank).toBeGreaterThan(0);
      expect(rows.filter((row) => row.keywordRank > 0)).toHaveLength(1);
    });

    it('ranks a tender found by both branches above single branch hits', async () => {
      const rows = await candidates({
        tsQuery: buildKeywordTsQuery(['accessibility audit']),
        vectorLimit: 200,
      });
      const near = rows.find((row) => row.tenderVersionId === ids.get('near'));

      expect(keyOf(rows[0]?.tenderVersionId ?? '')).toBe('keywordOnly');
      expect(rows[0]?.rrf).toBeGreaterThan(near?.rrf ?? Number.POSITIVE_INFINITY);
    });

    it('caps the candidate list', async () => {
      const rows = await candidates({ candidateCap: 2 });

      expect(rows.map((row) => keyOf(row.tenderVersionId))).toEqual(['near', 'austria']);
    });

    it('returns nothing when no tender is in the preferred countries', async () => {
      const rows = await candidates({ countries: ['ES'] });

      expect(rows).toEqual([]);
    });

    it('is deterministic across runs', async () => {
      const first = await candidates();
      const second = await candidates();

      expect(second).toEqual(first);
    });
  });

  describe('inputs query', () => {
    it('returns the same inputs for one tender as the candidate query', async () => {
      const [fromCandidates] = (await candidates()).filter(
        (row) => row.tenderVersionId === ids.get('mid'),
      );
      const rows = await worker.transaction((tx) =>
        findMatchInputs(tx, {
          embedding: atAngle(0),
          tsQuery: '',
          tenderVersionId: ids.get('mid') ?? '',
          ...FILTER,
        }),
      );

      expect(rows).toHaveLength(1);
      expect({ ...rows[0], rrf: null }).toEqual({ ...fromCandidates, rrf: null });
    });

    it('returns nothing for a tender that is filtered out', async () => {
      for (const key of ['france', 'expired', 'archived', 'superseded', 'notEmbedded', 'tooBig']) {
        const rows = await worker.transaction((tx) =>
          findMatchInputs(tx, {
            embedding: atAngle(0),
            tsQuery: '',
            tenderVersionId: ids.get(key) ?? '',
            ...FILTER,
          }),
        );
        expect(rows, key).toEqual([]);
      }
    });
  });

  describe('upsert', () => {
    function rowsFor(ws: WorkspaceRefs, keys: string[], score: number) {
      return keys.map((key) => ({
        workspaceId: ws.workspaceId,
        profileVersionId: ws.profileVersionId,
        tenderVersionId: ids.get(key) ?? '',
        featureScore: score,
        features: { semantic: 0.5, cpv: 1, country: 1, value: 1, keywords: 0 },
      }));
    }

    const scope = (ws: WorkspaceRefs) => ({ workspaceId: ws.workspaceId, userId: 'system:match' });

    it('is idempotent and never resets status or judgement', async () => {
      const first = await worker.withWorkspace(scope(workspaceA), (tx) =>
        upsertMatches(tx, rowsFor(workspaceA, ['near', 'mid'], 70), OPTIONS),
      );
      const nearId = first.find((row) => row.tenderVersionId === ids.get('near'))?.id ?? '';
      await admin.query(
        `update matches set status = 'saved',
           judge = '{"relevant":true,"confidence":0.8,"reasons":[],"promptVersion":"v1"}'::jsonb
         where id = $1`,
        [nearId],
      );

      const again = await worker.withWorkspace(scope(workspaceA), (tx) =>
        upsertMatches(tx, rowsFor(workspaceA, ['near', 'mid'], 70), OPTIONS),
      );
      const count = await admin.query(
        'select count(*)::int as n from matches where profile_version_id = $1 and tender_version_id = any($2)',
        [workspaceA.profileVersionId, [ids.get('near'), ids.get('mid')]],
      );
      const saved = await admin.query('select status, final_score::float8 as final from matches where id = $1', [
        nearId,
      ]);

      expect(first).toHaveLength(2);
      expect(again.map((row) => row.id).sort()).toEqual(first.map((row) => row.id).sort());
      expect(count.rows[0].n).toBe(2);
      expect(saved.rows[0].status).toBe('saved');
      expect(saved.rows[0].final).toBe(78);
    });

    it('recomputes the blended score when the feature score changes', async () => {
      const [row] = await worker.withWorkspace(scope(workspaceA), (tx) =>
        upsertMatches(tx, rowsFor(workspaceA, ['near'], 50), OPTIONS),
      );

      expect(row).toMatchObject({ featureScore: 50, finalScore: 66, isJudged: true });
    });

    it('uses the feature score alone for an unjudged match', async () => {
      const [row] = await worker.withWorkspace(scope(workspaceA), (tx) =>
        upsertMatches(tx, rowsFor(workspaceA, ['mid'], 61.25), OPTIONS),
      );

      expect(row).toMatchObject({ featureScore: 61.25, finalScore: 61.25, isJudged: false });
    });

    it('refuses to write another workspace', async () => {
      await expect(
        worker.withWorkspace(scope(workspaceB), (tx) =>
          upsertMatches(tx, rowsFor(workspaceA, ['far'], 60), OPTIONS),
        ),
      ).rejects.toThrow(/row-level security|violates/);
    });

    it('rejects scores outside 0 to 100', async () => {
      await expect(
        worker.withWorkspace(scope(workspaceA), (tx) =>
          upsertMatches(tx, rowsFor(workspaceA, ['far'], 140), OPTIONS),
        ),
      ).rejects.toThrow();
    });
  });

  describe('high score notifications', () => {
    it('notifies members once and skips low scores and dismissed matches', async () => {
      const scope = { workspaceId: workspaceA.workspaceId, userId: 'system:match' };
      const rows = await worker.withWorkspace(scope, (tx) =>
        upsertMatches(
          tx,
          ['far', 'unknownValue', 'austria'].map((key, index) => ({
            workspaceId: workspaceA.workspaceId,
            profileVersionId: workspaceA.profileVersionId,
            tenderVersionId: ids.get(key) ?? '',
            featureScore: [85, 40, 90][index] ?? 0,
            features: {},
          })),
          OPTIONS,
        ),
      );
      const austriaId = rows.find((row) => row.tenderVersionId === ids.get('austria'))?.id ?? '';
      await admin.query("update matches set status = 'dismissed' where id = $1", [austriaId]);
      const matchIds = rows.map((row) => row.id);

      const first = await worker.withWorkspace(scope, (tx) => notifyHighMatches(tx, matchIds, 80));
      const second = await worker.withWorkspace(scope, (tx) => notifyHighMatches(tx, matchIds, 80));
      const stored = await admin.query(
        `select user_id, payload ->> 'title' as title from notifications
         where workspace_id = $1 and kind = 'match_high' and payload ->> 'matchId' is not null`,
        [workspaceA.workspaceId],
      );

      expect(first).toBe(1);
      expect(second).toBe(0);
      expect(stored.rows).toEqual([{ user_id: workspaceA.userId, title: 'Generic notice far' }]);
    });
  });

  describe('row level security on the semantic path', () => {
    it('never exposes another workspace through a similarity query', async () => {
      const db = createTenantClient(urlFor('app_user'));
      try {
        const query = (ws: WorkspaceRefs) =>
          db.withWorkspace({ workspaceId: ws.workspaceId, userId: ws.userId }, (tx) =>
            tx.$queryRaw<Array<{ tenderVersionId: string }>>`
              select m.tender_version_id as "tenderVersionId"
              from matches m
              join tender_chunks c on c.tender_version_id = m.tender_version_id
              order by c.embedding <=> ${toVectorLiteral(atAngle(0))}::vector
              limit 50`,
          );

        const asA = await query(workspaceA);
        const asB = await query(workspaceB);

        expect(asA.map((row) => row.tenderVersionId)).toContain(ids.get('near'));
        expect(asB.map((row) => row.tenderVersionId)).toEqual([shared.tenderVersionId]);
      } finally {
        await db.close();
      }
    });
  });
});
