import { randomUUID } from 'node:crypto';
import type { BoardItemDto, PipelineActivityDto } from '@noticelens/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AuthHarness, type RegisteredUser, bootAuthApp, registerVerified } from './helpers/auth-harness';
import { seedTender } from './helpers/pipeline-fixtures';
import { seedWorkspace } from './helpers/workspace-fixtures';

interface ErrorBody {
  error: { code: string; details?: { currentVersion: number; updatedBy: string | null } };
}

describe('pipeline API', () => {
  let harness: AuthHarness;
  let owner: RegisteredUser;
  let ana: RegisteredUser;
  let viewer: RegisteredUser;
  let outsider: RegisteredUser;
  let proId: string;
  let freeId: string;
  let otherProId: string;

  const base = (id = proId) => `/api/v1/w/${id}`;

  async function save(tenderId: string, stage?: string, user = owner, ws = proId) {
    const res = await user.client.send('POST', `${base(ws)}/pipeline`, {
      body: { tenderId, ...(stage ? { stage } : {}) },
    });
    return res;
  }

  async function board(user = owner, ws = proId): Promise<BoardItemDto[]> {
    const res = await user.client.send('GET', `${base(ws)}/pipeline`);
    expect(res.status).toBe(200);
    return res.body as BoardItemDto[];
  }

  async function eventKinds(itemId: string): Promise<string[]> {
    const rows = await harness.admin.query<{ kind: string }>(
      'select kind from pipeline_events where item_id = $1 order by id',
      [itemId],
    );
    return rows.rows.map((row) => row.kind);
  }

  const viewerlessStale = (id: string) =>
    ana.client.send('PATCH', `${base()}/pipeline/${id}`, { body: { version: 1, stage: 'lost' } });

  beforeAll(async () => {
    harness = await bootAuthApp();
    owner = await registerVerified(harness, { name: 'Owen Owner' });
    ana = await registerVerified(harness, { name: 'Ana Krause' });
    viewer = await registerVerified(harness);
    outsider = await registerVerified(harness);
    proId = (
      await seedWorkspace(
        harness,
        { [owner.userId]: 'owner', [ana.userId]: 'member', [viewer.userId]: 'viewer' },
        'pro',
      )
    ).id;
    freeId = (await seedWorkspace(harness, { [owner.userId]: 'owner' })).id;
    otherProId = (await seedWorkspace(harness, { [owner.userId]: 'owner' }, 'pro')).id;
  });

  afterAll(async () => {
    await harness.close();
  });

  it('creates an item once and records a single created event', async () => {
    const tenderId = await seedTender(harness);
    const first = await save(tenderId);
    const second = await save(tenderId);
    const id = (first.body as { id: string }).id;

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect((second.body as { id: string }).id).toBe(id);
    expect(await eventKinds(id)).toEqual(['created']);
  });

  it('records one created event when two saves race', async () => {
    const tenderId = await seedTender(harness);
    const [a, b] = await Promise.all([save(tenderId), save(tenderId, undefined, ana)]);
    const id = (a.body as { id: string }).id;

    expect((b.body as { id: string }).id).toBe(id);
    expect(await eventKinds(id)).toEqual(['created']);
  });

  it('lists the board with tender facts and lets a viewer read it', async () => {
    const tenderId = await seedTender(harness, 'Visible title');
    await save(tenderId, 'qualifying');
    const items = await board(viewer);
    const item = items.find((entry) => entry.tenderId === tenderId);

    expect(item).toMatchObject({
      title: 'Visible title',
      buyerName: 'Stadt Leipzig',
      stage: 'qualifying',
      version: 1,
      assignee: null,
      score: null,
      decision: null,
      commentCount: 0,
    });
  });

  it('moves a card, bumps the version and writes a stage_changed event', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    const res = await owner.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 1, stage: 'preparing' },
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, stage: 'preparing', version: 2 });
    const rows = await harness.admin.query<{ data: unknown }>(
      "select data from pipeline_events where item_id = $1 and kind = 'stage_changed'",
      [id],
    );
    expect(rows.rows[0]?.data).toEqual({ from: 'watching', to: 'preparing' });
  });

  it('lets exactly one of two concurrent PATCHes with the same version win', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    const [a, b] = await Promise.all([
      owner.client.send('PATCH', `${base()}/pipeline/${id}`, { body: { version: 1, stage: 'won' } }),
      ana.client.send('PATCH', `${base()}/pipeline/${id}`, { body: { version: 1, stage: 'lost' } }),
    ]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    const winner = a.status === 200 ? owner : ana;
    const error = (loser.body as ErrorBody).error;
    expect(error.code).toBe('CONFLICT_STALE');
    expect(error.details?.currentVersion).toBe(2);
    expect(error.details?.updatedBy).toBe(winner === owner ? 'Owen Owner' : 'Ana Krause');
    const row = await harness.admin.query('select version from pipeline_items where id = $1', [id]);
    expect(row.rows[0]).toEqual({ version: 2 });
    expect(await eventKinds(id)).toEqual(['created', 'stage_changed']);
  });

  it('rejects a stale version', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    await owner.client.send('PATCH', `${base()}/pipeline/${id}`, { body: { version: 1, stage: 'won' } });
    const stale = await ana.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 1, stage: 'lost' },
    });

    expect(stale.status).toBe(409);
  });

  it('orders cards inside a column with fractional positions', async () => {
    const ids: string[] = [];
    for (const title of ['A', 'B', 'C']) {
      ids.push(((await save(await seedTender(harness, title), 'submitted')).body as { id: string }).id);
    }
    const [a, b, c] = ids as [string, string, string];
    const order = async () =>
      (await board()).filter((item) => ids.includes(item.id)).map((item) => item.title);

    expect(await order()).toEqual(['A', 'B', 'C']);
    const move = await owner.client.send('PATCH', `${base()}/pipeline/${c}`, {
      body: { version: 1, stage: 'submitted', afterId: a, beforeId: b },
    });
    expect(move.status).toBe(200);
    expect(await order()).toEqual(['A', 'C', 'B']);
    const head = await owner.client.send('PATCH', `${base()}/pipeline/${b}`, {
      body: { version: 1, beforeId: a },
    });
    expect(head.status).toBe(200);
    expect(await order()).toEqual(['B', 'A', 'C']);
    expect(await eventKinds(c)).toContain('moved');
  });

  it('places a card by one neighbour and rejects inverted neighbours', async () => {
    const ids: string[] = [];
    for (const title of ['P', 'Q', 'R']) {
      ids.push(((await save(await seedTender(harness, title), 'lost')).body as { id: string }).id);
    }
    const [p, q, r] = ids as [string, string, string];
    const order = async () =>
      (await board()).filter((item) => ids.includes(item.id)).map((item) => item.title);
    const lone = await owner.client.send('PATCH', `${base()}/pipeline/${r}`, {
      body: { version: 1, stage: 'lost', afterId: p },
    });
    const inverted = await owner.client.send('PATCH', `${base()}/pipeline/${q}`, {
      body: { version: 1, stage: 'lost', afterId: r, beforeId: p },
    });

    expect(lone.status).toBe(200);
    expect(await order()).toEqual(['P', 'R', 'Q']);
    expect(inverted.status).toBe(422);
  });

  it('names the mover, not a commenter, in the conflict', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    await owner.client.send('PATCH', `${base()}/pipeline/${id}`, { body: { version: 1, stage: 'won' } });
    await ana.client.send('POST', `${base()}/pipeline/${id}/comments`, { body: { body: 'nice' } });
    const stale = await viewerlessStale(id);

    expect((stale.body as ErrorBody).error.details?.updatedBy).toBe('Owen Owner');
  });

  it('assigns a member, notifies them, and rejects a non-member', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    const bad = await owner.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 1, assigneeId: outsider.userId },
    });
    expect(bad.status).toBe(422);

    const ok = await owner.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 1, assigneeId: ana.userId },
    });
    expect(ok.status).toBe(200);
    const notes = await harness.admin.query<{ user_id: string; kind: string }>(
      "select user_id, kind from notifications where payload->>'itemId' = $1",
      [id],
    );
    expect(notes.rows).toEqual([{ user_id: ana.userId, kind: 'assigned' }]);

    const self = await ana.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 2, assigneeId: ana.userId },
    });
    expect(self.status).toBe(200);
    const after = await harness.admin.query("select 1 from notifications where payload->>'itemId' = $1", [id]);
    expect(after.rowCount).toBe(1);
  });

  it('filters the board by assignee', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    await owner.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 1, assigneeId: ana.userId },
    });
    const res = await owner.client.send('GET', `${base()}/pipeline?assigneeId=${ana.userId}`);
    const items = res.body as BoardItemDto[];

    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.assignee?.id === ana.userId)).toBe(true);
  });

  it('returns the full history in order', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    await owner.client.send('PATCH', `${base()}/pipeline/${id}`, { body: { version: 1, stage: 'qualifying' } });
    await owner.client.send('PATCH', `${base()}/pipeline/${id}`, { body: { version: 2, assigneeId: ana.userId } });
    await ana.client.send('POST', `${base()}/pipeline/${id}/comments`, { body: { body: 'Looks good' } });
    const res = await viewer.client.send('GET', `${base()}/pipeline/${id}/events`);
    const items = res.body as PipelineActivityDto[];

    expect(res.status).toBe(200);
    expect(items.map((item) => item.kind)).toEqual(['created', 'stage_changed', 'assigned', 'comment']);
    expect(items[1]).toMatchObject({ from: 'watching', to: 'qualifying', actor: { name: 'Owen Owner' } });
    expect(items[2]?.assignee?.id).toBe(ana.userId);
    expect(items[3]?.body).toBe('Looks good');
  });

  it('enforces roles and workspace isolation', async () => {
    const { id } = (await save(await seedTender(harness))).body as { id: string };
    const asViewer = await viewer.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 1, stage: 'won' },
    });
    const viewerSave = await save(await seedTender(harness), undefined, viewer);
    const cross = await outsider.client.send('PATCH', `${base()}/pipeline/${id}`, {
      body: { version: 1, stage: 'won' },
    });
    const unknown = await owner.client.send('PATCH', `${base()}/pipeline/${randomUUID()}`, {
      body: { version: 1, stage: 'won' },
    });
    const crossWorkspace = await owner.client.send('PATCH', `${base(otherProId)}/pipeline/${id}`, {
      body: { version: 1, stage: 'won' },
    });

    expect(asViewer.status).toBe(403);
    expect(viewerSave.status).toBe(403);
    expect(cross.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(crossWorkspace.status).toBe(404);
  });

  it('blocks writes on the Free plan and keeps reads open', async () => {
    const tenderId = await seedTender(harness);
    const write = await save(tenderId, undefined, owner, freeId);
    const read = await owner.client.send('GET', `${base(freeId)}/pipeline`);

    expect(write.status).toBe(402);
    expect((write.body as ErrorBody).error.code).toBe('PLAN_LIMIT_REACHED');
    expect(read.status).toBe(200);
  });
});
