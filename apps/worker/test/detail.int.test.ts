import { createWorkerClient, type WorkerClient } from '@noticelens/db';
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
  BID_ASSIST_PROMPT_VERSION,
  CHECKLIST_PROMPT_VERSION,
  bidAssistJobKey,
  tenderWaitersKey,
  checklistJobKey,
  type TenderAiPayload,
  type WorkspaceEventDto,
} from '@noticelens/shared';
import { Redis } from 'ioredis';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runBidAssist } from '../src/detail/bid-assist';
import { runChecklist } from '../src/detail/checklist';
import type { DetailDeps } from '../src/detail/deps';
import { RedisSummaryNotifier } from '../src/enrich/summary-notifier';

const NOTICE = 'Tenderers must hold ISO 27001 certification. The contract runs for 24 months.';
const requirements = [
  { id: 'r1', text: 'ISO 27001 certification', category: 'certification', mandatory: true, quote: 'must hold ISO 27001 certification' },
  { id: 'r2', text: 'Contract of 24 months', category: 'other', mandatory: false, quote: 'runs for 24 months' },
];
const profileFields = {
  summary: 'We build secure public sector platforms.',
  services: ['Web development'],
  sectors: [],
  technologies: [],
  certifications: ['ISO 27001'],
  pastClients: [],
};
const profilePreferences = {
  countries: ['DE'],
  languages: ['en'],
  valueMinEur: 50_000,
  valueMaxEur: 300_000,
  cpvCodes: ['72212000'],
};

describe('tender detail AI jobs', () => {
  let db: WorkerClient;
  let admin: pg.Client;
  let dropDatabase: () => Promise<void>;
  let refs: WorkspaceRefs;
  let otherTenderVersionId: string;
  const generate = vi.fn();
  const logger = { info: vi.fn(), warn: vi.fn() };
  const published: WorkspaceEventDto[] = [];

  const deps = (withLlm = true): DetailDeps => ({
    db,
    llm: withLlm ? { gateway: { generate } as never } : undefined,
    events: {
      publish: (event) => {
        published.push(event);
        return Promise.resolve();
      },
    },
    logger,
  });
  const payload = (profileVersionId = refs.profileVersionId, tenderVersionId = refs.tenderVersionId): TenderAiPayload => ({
    jobKey: checklistJobKey(profileVersionId, tenderVersionId),
    workspaceId: refs.workspaceId,
    userId: refs.userId,
    profileVersionId,
    tenderVersionId,
  });
  const bidPayload = (tenderVersionId = refs.tenderVersionId): TenderAiPayload => ({
    ...payload(refs.profileVersionId, tenderVersionId),
    jobKey: bidAssistJobKey(refs.profileVersionId, tenderVersionId),
  });

  async function results(kind: string) {
    const { rows } = await admin.query<{ profile_version_id: string; result: Record<string, unknown> }>(
      'select profile_version_id, result from tender_ai_results where kind = $1 order by created_at',
      [kind],
    );
    return rows;
  }

  beforeAll(async () => {
    const database = await createIsolatedDatabase(getTestInfra());
    dropDatabase = database.drop;
    db = createWorkerClient(database.urlFor('app_worker'));
    admin = new pg.Client({ connectionString: database.url });
    await admin.connect();
    const shared = await createSharedTenderData(admin);
    refs = await seedWorkspaceWithData(admin, shared);
    await admin.query('delete from tender_ai_results');
    await admin.query(
      'update tender_versions set title_en = $2, description_en = $3, requirements = $4::jsonb, summary = $5::jsonb where id = $1',
      [
        refs.tenderVersionId,
        'Secure hosting',
        NOTICE,
        JSON.stringify(requirements),
        JSON.stringify({ whatTheyWant: 'Hosting' }),
      ],
    );
    await admin.query('update profile_versions set fields = $1::jsonb, preferences = $2::jsonb where id = $3', [
      JSON.stringify(profileFields),
      JSON.stringify(profilePreferences),
      refs.profileVersionId,
    ]);
    const other = await insertRow(admin, 'tenders', globalValues.tenders());
    const otherVersion = await insertRow(admin, 'tender_versions', {
      ...globalValues.tender_versions(idOf(other)),
      title_en: 'Other tender',
      description_en: 'Nothing special here.',
      requirements: JSON.stringify([]),
    });
    otherTenderVersionId = idOf(otherVersion);
  });

  beforeEach(async () => {
    generate.mockReset();
    logger.info.mockReset();
    logger.warn.mockReset();
    published.length = 0;
    await admin.query('delete from tender_ai_results');
    await admin.query('update bid_decisions set ai_recommendation = null');
  });

  afterAll(async () => {
    await db?.close();
    await admin?.end();
    await dropDatabase?.();
  });

  describe('checklist', () => {
    const reply = (items: unknown[]) => generate.mockResolvedValue({ data: { items }, cached: false });

    it('stores one item per requirement and publishes an event', async () => {
      reply([
        { requirementId: 'r1', status: 'met', explanation: 'ISO 27001 is listed.' },
        { requirementId: 'r2', status: 'unclear', explanation: 'Not stated.' },
      ]);

      const result = await runChecklist(deps(), payload());
      const [row] = await results('checklist');

      expect(result).toBe('done');
      expect(row?.result).toMatchObject({ promptVersion: CHECKLIST_PROMPT_VERSION });
      expect((row?.result.items as unknown[]).length).toBe(2);
      expect(published).toEqual([
        { type: 'tender', workspaceId: refs.workspaceId, tenderId: refs.tenderId, kind: 'checklist' },
      ]);
    });

    it('drops unknown requirement ids and fills missing ones as unclear', async () => {
      reply([
        { requirementId: 'r1', status: 'met', explanation: 'Listed.' },
        { requirementId: 'r9', status: 'met', explanation: 'Invented.' },
      ]);

      await runChecklist(deps(), payload());
      const items = (await results('checklist'))[0]?.result.items as Array<{ requirementId: string; status: string }>;

      expect(items.map((item) => item.requirementId)).toEqual(['r1', 'r2']);
      expect(items[1]?.status).toBe('unclear');
    });

    it('does nothing on a second run for the same profile and tender version', async () => {
      reply([{ requirementId: 'r1', status: 'met', explanation: 'Listed.' }]);
      await runChecklist(deps(), payload());
      generate.mockClear();

      const again = await runChecklist(deps(), payload());

      expect(again).toBe('skipped');
      expect(generate).not.toHaveBeenCalled();
      expect(await results('checklist')).toHaveLength(1);
    });

    it('creates a second checklist for a new profile version', async () => {
      reply([{ requirementId: 'r1', status: 'met', explanation: 'Listed.' }]);
      await runChecklist(deps(), payload());
      const next = await insertRow(admin, 'profile_versions', {
        workspace_id: refs.workspaceId,
        profile_id: refs.profileId,
        version: 99,
        fields: JSON.stringify(profileFields),
        preferences: JSON.stringify(profilePreferences),
        created_by: refs.userId,
      });

      await runChecklist(deps(), payload(idOf(next)));

      expect(await results('checklist')).toHaveLength(2);
      expect(generate).toHaveBeenCalledTimes(2);
    });

    it('stores an empty checklist without a model call when the notice has no requirements', async () => {
      const result = await runChecklist(deps(), payload(refs.profileVersionId, otherTenderVersionId));
      const [row] = await results('checklist');

      expect(result).toBe('done');
      expect(row?.result.items).toEqual([]);
      expect(generate).not.toHaveBeenCalled();
    });

    it('fails without an LLM gateway', async () => {
      await expect(runChecklist(deps(false), payload())).rejects.toThrow('LLM gateway');
    });
  });

  describe('bid assist', () => {
    const output = (patch: Record<string, unknown> = {}) => ({
      choice: 'bid',
      strengths: [{ text: 'Holds ISO 27001', quote: null }],
      gaps: [],
      risks: [
        { text: 'Long contract', quote: 'The contract runs for 24 months' },
        { text: 'Invented risk', quote: 'a sentence that is not in the notice' },
      ],
      effort: 'medium',
      rationale: 'Good fit.',
      ...patch,
    });

    it('stores a grounded recommendation and drops items with a fake quote', async () => {
      generate.mockResolvedValue({ data: output(), cached: false });

      const result = await runBidAssist(deps(), bidPayload());
      const [row] = await results('bid_assist');
      const stored = row?.result as { risks: Array<{ text: string }>; strengths: unknown[]; promptVersion: string };

      expect(result).toBe('done');
      expect(stored.promptVersion).toBe(BID_ASSIST_PROMPT_VERSION);
      expect(stored.strengths).toHaveLength(1);
      expect(stored.risks.map((risk) => risk.text)).toEqual(['Long contract']);
      expect(published[0]).toMatchObject({ kind: 'bid_assist', tenderId: refs.tenderId });
    });

    it('also writes the recommendation to the pipeline decision without touching the decision', async () => {
      await admin.query("update bid_decisions set decision = 'no_bid', reason = 'Too far' where item_id = $1", [refs.itemId]);
      generate.mockResolvedValue({ data: output(), cached: false });

      await runBidAssist(deps(), bidPayload());
      const { rows } = await admin.query<{ ai_recommendation: { choice: string } | null; decision: string; reason: string }>(
        'select ai_recommendation, decision, reason from bid_decisions where item_id = $1',
        [refs.itemId],
      );

      expect(rows[0]?.ai_recommendation?.choice).toBe('bid');
      expect(rows[0]?.decision).toBe('no_bid');
      expect(rows[0]?.reason).toBe('Too far');
    });

    it('stores only the result row when the tender is not in the pipeline', async () => {
      generate.mockResolvedValue({ data: output({ risks: [] }), cached: false });
      const before = await admin.query('select count(*)::int as n from bid_decisions');

      await runBidAssist(deps(), bidPayload(otherTenderVersionId));
      const after = await admin.query('select count(*)::int as n from bid_decisions');

      expect(await results('bid_assist')).toHaveLength(1);
      expect(after.rows[0].n).toBe(before.rows[0].n);
    });

    it('is a no-op on the second run', async () => {
      generate.mockResolvedValue({ data: output(), cached: false });
      await runBidAssist(deps(), bidPayload());
      generate.mockClear();

      expect(await runBidAssist(deps(), bidPayload())).toBe('skipped');
      expect(generate).not.toHaveBeenCalled();
    });

    it('puts the notice and profile into documents and never into the system text', async () => {
      generate.mockResolvedValue({ data: output({ risks: [] }), cached: false });

      await runBidAssist(deps(), bidPayload());
      const request = generate.mock.calls[0]?.[0] as { input: { documents: Array<{ id: string }> }; cacheScope: string };

      expect(request.input.documents.map((document) => document.id)).toEqual(['notice', 'summary', 'checklist', 'profile']);
      expect(request.cacheScope).toBe('workspace');
    });
  });

  describe('summary waiters', () => {
    let redis: Redis;
    const prefix = uniqueRedisPrefix();

    beforeAll(() => {
      redis = new Redis(getTestInfra().redisUrl);
    });

    afterAll(async () => {
      await redis.quit();
    });

    it('notifies every waiting workspace once and clears the set', async () => {
      const notifier = new RedisSummaryNotifier(redis, prefix, deps().events);
      await redis.sadd(tenderWaitersKey(prefix, refs.tenderVersionId), refs.workspaceId, otherTenderVersionId);

      await notifier.summaryReady(refs.tenderVersionId, refs.tenderId);
      await notifier.summaryReady(refs.tenderVersionId, refs.tenderId);

      expect(published).toHaveLength(2);
      expect(published.every((event) => event.type === 'tender' && event.kind === 'summary')).toBe(true);
      expect(await redis.exists(tenderWaitersKey(prefix, refs.tenderVersionId))).toBe(0);
    });
  });
});
