import { randomUUID } from 'node:crypto';
import { toVectorLiteral } from '@noticelens/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { QUERY_EMBEDDER } from '../src/tokens';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
} from './helpers/auth-harness';
import { seedWorkspace } from './helpers/workspace-fixtures';

const DIMENSIONS = 384;
const DAY_MS = 24 * 60 * 60 * 1000;

function atAngle(theta: number): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  vector[0] = Math.cos(theta);
  vector[1] = Math.sin(theta);
  return vector;
}

interface Seed {
  key: string;
  score: number;
  theta: number;
  country?: string;
  cpv?: string;
  valueCents?: number | null;
  deadlineDays?: number;
  title?: string;
  status?: string;
  judged?: boolean;
}

interface FeedBody {
  items: Array<{
    tender: { id: string; title: string; buyer: { country: string } };
    match: { id: string; score: number; aiChecked: boolean; status: string; reasons: unknown[] };
  }>;
  nextCursor: string | null;
}

describe('FR-MAT feed API', () => {
  let harness: AuthHarness;
  let owner: RegisteredUser;
  let viewer: RegisteredUser;
  let outsider: RegisteredUser;
  let workspaceId: string;
  let otherWorkspaceId: string;
  let profileId: string;
  let otherProfileId: string;
  const matchIds = new Map<string, string>();
  const tenderIds = new Map<string, string>();

  const feedPath = (query = '', id = workspaceId) => `/api/v1/w/${id}/tenders?${query}`;
  const titles = (body: FeedBody) => body.items.map((item) => item.tender.title);

  async function addProfile(ws: string, userId: string): Promise<{ profileId: string; versionId: string }> {
    const profile = await harness.admin.query<{ id: string }>(
      'insert into company_profiles (workspace_id, name) values ($1, $2) returning id',
      [ws, 'Acme'],
    );
    const pid = profile.rows[0]?.id ?? '';
    const version = await harness.admin.query<{ id: string }>(
      `insert into profile_versions (workspace_id, profile_id, version, fields, preferences, created_by)
       values ($1, $2, 1, '{}'::jsonb, '{}'::jsonb, $3) returning id`,
      [ws, pid, userId],
    );
    const vid = version.rows[0]?.id ?? '';
    await harness.admin.query('update company_profiles set current_version_id = $1 where id = $2', [vid, pid]);
    return { profileId: pid, versionId: vid };
  }

  async function addMatch(versionId: string, ws: string, seed: Seed): Promise<void> {
    const buyer = await harness.admin.query<{ id: string }>(
      "insert into buyers (country, name, normalized_name) values ($1, $2, $3) returning id",
      [seed.country ?? 'DE', `Buyer ${seed.key}`, `buyer ${seed.key} ${randomUUID()}`],
    );
    const tender = await harness.admin.query<{ id: string }>(
      'insert into tenders (ted_publication_number, buyer_id) values ($1, $2) returning id',
      [`2026-${randomUUID().slice(0, 8)}`, buyer.rows[0]?.id],
    );
    const title = seed.title ?? `Notice ${seed.key}`;
    const version = await harness.admin.query<{ id: string }>(
      `insert into tender_versions (tender_id, content_hash, raw, title_original, title_en, country, cpv_codes,
         estimated_value_cents, currency, published_at, deadline_at, ted_url, pipeline_state)
       values ($1, $2, '{}'::jsonb, $3, $3, $4, $5, $6, 'EUR', now() - interval '1 day',
               now() + ($7 || ' days')::interval, 'https://ted.europa.eu/x', 'embedded') returning id`,
      [
        tender.rows[0]?.id,
        randomUUID(),
        title,
        seed.country ?? 'DE',
        [seed.cpv ?? '72212000'],
        seed.valueCents === undefined ? 10_000_000 : seed.valueCents,
        String(seed.deadlineDays ?? 30),
      ],
    );
    const tvId = version.rows[0]?.id ?? '';
    await harness.admin.query(
      `insert into tender_chunks (tender_version_id, ord, section, content, char_start, char_end, embedding)
       values ($1, 0, 'description', $2, 0, 10, $3::vector)`,
      [tvId, title, toVectorLiteral(atAngle(seed.theta))],
    );
    const judge = seed.judged
      ? JSON.stringify({
          relevant: true,
          confidence: 0.9,
          reasons: [{ text: 'Fits', quote: title }],
          promptVersion: 'v1',
        })
      : null;
    const match = await harness.admin.query<{ id: string }>(
      `insert into matches (workspace_id, profile_version_id, tender_version_id, feature_score, features,
         judge, final_score, weights_version, status)
       values ($1, $2, $3, $4, '{"semantic":0.5,"cpv":1,"country":1,"value":1,"keywords":0}'::jsonb,
               $5::jsonb, $4, 'mw-v1', $6::match_status) returning id`,
      [ws, versionId, tvId, seed.score, judge, seed.status ?? 'new'],
    );
    matchIds.set(seed.key, match.rows[0]?.id ?? '');
    tenderIds.set(seed.key, tender.rows[0]?.id ?? '');
  }

  beforeAll(async () => {
    harness = await bootAuthApp(
      {},
      {
        overrideProviders: [
          { token: QUERY_EMBEDDER, value: { embed: () => Promise.resolve(atAngle(0)) } },
        ],
      },
    );
    owner = await registerVerified(harness);
    viewer = await registerVerified(harness);
    outsider = await registerVerified(harness);
    workspaceId = (
      await seedWorkspace(harness, { [owner.userId]: 'owner', [viewer.userId]: 'viewer' })
    ).id;
    otherWorkspaceId = (await seedWorkspace(harness, { [outsider.userId]: 'owner' })).id;
    const mine = await addProfile(workspaceId, owner.userId);
    const theirs = await addProfile(otherWorkspaceId, outsider.userId);
    profileId = mine.profileId;
    otherProfileId = theirs.profileId;

    const seeds: Seed[] = [
      { key: 'a', score: 92, theta: 1.2, judged: true, title: 'Web portal rebuild' },
      { key: 'b', score: 81, theta: 0.1, title: 'Accessibility audit' },
      { key: 'c', score: 70, theta: 0.5, country: 'AT', cpv: '48000000', deadlineDays: 5 },
      { key: 'd', score: 55, theta: 0.9, valueCents: null, deadlineDays: 60 },
      { key: 'e', score: 40, theta: 1.4, valueCents: 90_000_000, title: 'Road works' },
      { key: 'f', score: 85, theta: 0.3, status: 'dismissed' },
      { key: 'g', score: 60, theta: 0.7, status: 'saved' },
    ];
    for (const seed of seeds) await addMatch(mine.versionId, workspaceId, seed);
    await addMatch(theirs.versionId, otherWorkspaceId, { key: 'secret', score: 99, theta: 0.0, title: 'Secret' });
  });

  afterAll(async () => {
    await harness.close();
  });

  describe('feed', () => {
    it('lists open matches by score and hides dismissed ones', async () => {
      const res = await owner.client.send('GET', feedPath(`profileId=${profileId}`));
      const body = res.body as FeedBody;

      expect(res.status).toBe(200);
      expect(body.items.map((item) => item.match.score)).toEqual([92, 81, 70, 60, 55, 40]);
      expect(body.nextCursor).toBeNull();
    });

    it('maps the AI judged flag, reasons and breakdown', async () => {
      const body = (await owner.client.send('GET', feedPath(`profileId=${profileId}`))).body as FeedBody;
      const judged = body.items[0];
      const plain = body.items[1];

      expect(judged?.match).toMatchObject({ aiChecked: true });
      expect(judged?.match.reasons).toHaveLength(1);
      expect(plain?.match).toMatchObject({ aiChecked: false, reasons: [] });
    });

    it('pages with a cursor without gaps or repeats', async () => {
      const first = (await owner.client.send('GET', feedPath(`profileId=${profileId}&limit=4`))).body as FeedBody;
      const second = (
        await owner.client.send('GET', feedPath(`profileId=${profileId}&limit=4&cursor=${first.nextCursor}`))
      ).body as FeedBody;

      expect(first.items).toHaveLength(4);
      expect(first.nextCursor).not.toBeNull();
      expect([...first.items, ...second.items].map((item) => item.match.score)).toEqual([
        92, 81, 70, 60, 55, 40,
      ]);
      expect(second.nextCursor).toBeNull();
    });

    it('sorts by deadline and by newest with stable cursors', async () => {
      const byDeadline = (
        await owner.client.send('GET', feedPath(`profileId=${profileId}&sort=deadline&limit=3`))
      ).body as FeedBody;
      const rest = (
        await owner.client.send(
          'GET',
          feedPath(`profileId=${profileId}&sort=deadline&limit=3&cursor=${byDeadline.nextCursor}`),
        )
      ).body as FeedBody;

      expect(byDeadline.items[0]?.match.score).toBe(70);
      expect(byDeadline.items.length + rest.items.length).toBe(6);
      expect(rest.items.at(-1)?.match.score).toBe(55);

      const newest = (await owner.client.send('GET', feedPath(`profileId=${profileId}&sort=published`))).body as FeedBody;
      expect(newest.items).toHaveLength(6);
    });

    it('filters by score, country, cpv prefix, value and deadline', async () => {
      const get = async (query: string) =>
        (await owner.client.send('GET', feedPath(`profileId=${profileId}&${query}`))).body as FeedBody;

      expect((await get('minScore=80')).items.map((i) => i.match.score)).toEqual([92, 81]);
      expect((await get('country=AT')).items.map((i) => i.match.score)).toEqual([70]);
      expect((await get('cpv=48')).items.map((i) => i.match.score)).toEqual([70]);
      expect((await get('valueMin=500000')).items.map((i) => i.match.score)).toEqual([40]);
      expect((await get('valueMax=200000')).items.map((i) => i.match.score)).toEqual([92, 81, 70, 60]);
      const soon = new Date(Date.now() + 10 * DAY_MS).toISOString();
      expect((await get(`deadlineBefore=${encodeURIComponent(soon)}`)).items.map((i) => i.match.score)).toEqual([70]);
      expect((await get('status=saved')).items.map((i) => i.match.score)).toEqual([60]);
      expect((await get('status=dismissed')).items.map((i) => i.match.score)).toEqual([85]);
    });

    it('searches by keyword', async () => {
      const body = (
        await owner.client.send('GET', feedPath(`profileId=${profileId}&q=${encodeURIComponent('accessibility audit')}`))
      ).body as FeedBody;

      expect(titles(body)).toEqual(['Accessibility audit']);
    });

    it('ranks by similarity to the query in semantic mode', async () => {
      const first = (
        await owner.client.send('GET', feedPath(`profileId=${profileId}&q=anything&mode=semantic&limit=2`))
      ).body as FeedBody;
      const second = (
        await owner.client.send(
          'GET',
          feedPath(`profileId=${profileId}&q=anything&mode=semantic&limit=2&cursor=${first.nextCursor}`),
        )
      ).body as FeedBody;

      expect(first.items[0]?.match.score).toBe(81);
      expect(first.items[1]?.match.score).toBe(70);
      expect(second.items[0]?.match.score).toBe(60);
      expect(first.items.map((i) => i.match.id)).not.toContain(second.items[0]?.match.id);
    });

    it('never returns another workspace data', async () => {
      const own = (await owner.client.send('GET', feedPath(`profileId=${profileId}&q=secret`))).body as FeedBody;
      const foreign = await owner.client.send('GET', feedPath(`profileId=${otherProfileId}`));
      const asOutsider = await outsider.client.send('GET', feedPath(`profileId=${profileId}`, workspaceId));
      const semantic = (
        await outsider.client.send('GET', feedPath(`profileId=${otherProfileId}&q=x&mode=semantic`, otherWorkspaceId))
      ).body as FeedBody;

      expect(own.items).toEqual([]);
      expect(foreign.status).toBe(404);
      expect(asOutsider.status).toBe(404);
      expect(titles(semantic)).toEqual(['Secret']);
    });

    it('validates the query and the cursor', async () => {
      expect((await owner.client.send('GET', feedPath(''))).status).toBe(422);
      expect((await owner.client.send('GET', feedPath(`profileId=${profileId}&sort=bogus`))).status).toBe(422);
      expect((await owner.client.send('GET', feedPath(`profileId=${profileId}&cursor=garbage`))).status).toBe(422);
    });

    it('lets a viewer read', async () => {
      expect((await viewer.client.send('GET', feedPath(`profileId=${profileId}`))).status).toBe(200);
    });
  });

  describe('status and feedback', () => {
    const matchPath = (key: string, suffix = '', id = workspaceId) =>
      `/api/v1/w/${id}/matches/${matchIds.get(key)}${suffix}`;

    it('updates the status and hides a dismissed match from the feed', async () => {
      const res = await owner.client.send('PATCH', matchPath('e'), { body: { status: 'dismissed' } });
      const body = (await owner.client.send('GET', feedPath(`profileId=${profileId}`))).body as FeedBody;

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'dismissed' });
      expect(body.items.map((i) => i.match.score)).not.toContain(40);
    });

    it('marks seen only from new', async () => {
      const fromNew = await owner.client.send('PATCH', matchPath('d'), { body: { status: 'seen' } });
      const saved = await owner.client.send('PATCH', matchPath('g'), { body: { status: 'seen' } });

      expect(fromNew.body).toEqual({ status: 'seen' });
      expect(saved.body).toEqual({ status: 'saved' });
    });

    it('rejects a bad status, a viewer and a foreign workspace', async () => {
      expect((await owner.client.send('PATCH', matchPath('a'), { body: { status: 'new' } })).status).toBe(422);
      expect((await viewer.client.send('PATCH', matchPath('a'), { body: { status: 'saved' } })).status).toBe(403);
      expect((await outsider.client.send('PATCH', matchPath('a'), { body: { status: 'saved' } })).status).toBe(404);
      expect(
        (await outsider.client.send('PATCH', matchPath('a', '', otherWorkspaceId), { body: { status: 'saved' } })).status,
      ).toBe(404);
    });

    it('stores one vote per user and replaces it', async () => {
      const up = await owner.client.send('POST', matchPath('a', '/feedback'), { body: { vote: 1 } });
      const down = await owner.client.send('POST', matchPath('a', '/feedback'), {
        body: { vote: -1, comment: 'wrong country' },
      });
      const rows = await harness.admin.query('select vote, comment from match_feedback where match_id = $1', [
        matchIds.get('a'),
      ]);

      expect(up.status).toBe(204);
      expect(down.status).toBe(204);
      expect(rows.rows).toEqual([{ vote: -1, comment: 'wrong country' }]);
    });

    it('rejects feedback from a viewer and an invalid vote', async () => {
      expect((await viewer.client.send('POST', matchPath('a', '/feedback'), { body: { vote: 1 } })).status).toBe(403);
      expect((await owner.client.send('POST', matchPath('a', '/feedback'), { body: { vote: 0 } })).status).toBe(422);
    });
  });
});
