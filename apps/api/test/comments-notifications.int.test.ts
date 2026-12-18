import { randomUUID } from 'node:crypto';
import { handleOf, type NotificationListDto, type PipelineActivityDto } from '@noticelens/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AuthHarness, type RegisteredUser, bootAuthApp, registerVerified } from './helpers/auth-harness';
import { seedTender } from './helpers/pipeline-fixtures';
import { seedWorkspace } from './helpers/workspace-fixtures';

describe('comments and notifications', () => {
  let harness: AuthHarness;
  let owner: RegisteredUser;
  let ana: RegisteredUser;
  let jonas: RegisteredUser;
  let viewer: RegisteredUser;
  let outsider: RegisteredUser;
  let proId: string;
  let freeId: string;
  let itemId: string;
  let tenderId: string;

  const base = (id = proId) => `/api/v1/w/${id}`;
  const comment = (user: RegisteredUser, body: string, id = itemId, ws = proId) =>
    user.client.send('POST', `${base(ws)}/pipeline/${id}/comments`, { body: { body } });
  const list = async (user: RegisteredUser): Promise<NotificationListDto> =>
    (await user.client.send('GET', `${base()}/notifications`)).body as NotificationListDto;

  beforeAll(async () => {
    harness = await bootAuthApp();
    owner = await registerVerified(harness, { name: 'Owen Owner' });
    ana = await registerVerified(harness, { name: 'Ana Krause' });
    jonas = await registerVerified(harness);
    viewer = await registerVerified(harness);
    outsider = await registerVerified(harness);
    proId = (
      await seedWorkspace(
        harness,
        {
          [owner.userId]: 'owner',
          [ana.userId]: 'member',
          [jonas.userId]: 'member',
          [viewer.userId]: 'viewer',
        },
        'pro',
      )
    ).id;
    freeId = (await seedWorkspace(harness, { [owner.userId]: 'owner' })).id;
    tenderId = await seedTender(harness, 'Mentioned tender');
    const created = await owner.client.send('POST', `${base()}/pipeline`, { body: { tenderId } });
    itemId = (created.body as { id: string }).id;
  });

  afterAll(async () => {
    await harness.close();
  });

  it('notifies only the mentioned members, once, never the author or outsiders', async () => {
    const body = `@${handleOf(ana.email)} @${handleOf(ana.email)} @${handleOf(outsider.email)} @${handleOf(owner.email)} please review`;
    const res = await comment(owner, body);
    const stored = await harness.admin.query<{ mentions: string[] }>(
      'select mentions from comments where item_id = $1',
      [itemId],
    );

    expect(res.status).toBe(201);
    expect((res.body as PipelineActivityDto).body).toBe(body);
    expect(stored.rows[0]?.mentions).toEqual([ana.userId]);
    const anaList = await list(ana);
    expect(anaList.unreadCount).toBe(1);
    expect(anaList.items[0]).toMatchObject({
      kind: 'mention',
      title: 'Owen Owner mentioned you',
      body: 'Mentioned tender',
      href: `/app/tenders/${tenderId}`,
      isRead: false,
    });
    for (const other of [owner, jonas, viewer]) expect((await list(other)).items).toEqual([]);
    const outsiderRows = await harness.admin.query('select 1 from notifications where user_id = $1', [outsider.userId]);
    expect(outsiderRows.rowCount).toBe(0);
  });

  it('does not treat an email address as a mention', async () => {
    await comment(owner, `write to ${handleOf(jonas.email)}@example.com`);

    expect((await list(jonas)).items).toEqual([]);
  });

  it('lists assignment and strong-match notifications with readable text', async () => {
    await owner.client.send('PATCH', `${base()}/pipeline/${itemId}`, {
      body: { version: 1, assigneeId: jonas.userId },
    });
    await harness.admin.query(
      `insert into notifications (workspace_id, user_id, kind, payload)
       values ($1, $2, 'match_high', $3::jsonb)`,
      [proId, jonas.userId, JSON.stringify({ matchId: randomUUID(), tenderId, title: 'Portal', score: 91 })],
    );
    const items = (await list(jonas)).items;

    expect(items.map((item) => item.kind).sort()).toEqual(['assigned', 'match_high']);
    expect(items.find((item) => item.kind === 'assigned')?.title).toBe('Owen Owner assigned you a tender');
    expect(items.find((item) => item.kind === 'match_high')).toMatchObject({
      title: 'New strong match: 91',
      body: 'Portal',
    });
  });

  it('marks only my own notifications as read', async () => {
    const mine = (await list(ana)).items[0];
    const theirs = (await list(jonas)).items[0];
    const sneaky = await ana.client.send('POST', `${base()}/notifications/read`, { body: { ids: [theirs?.id] } });
    expect(sneaky.status).toBe(200);
    expect((await list(jonas)).unreadCount).toBe(2);

    const done = await ana.client.send('POST', `${base()}/notifications/read`, { body: { ids: [mine?.id] } });
    expect(done.body).toEqual({ unreadCount: 0 });
    expect((await list(ana)).items[0]?.isRead).toBe(true);

    const all = await jonas.client.send('POST', `${base()}/notifications/read`, { body: {} });
    expect(all.body).toEqual({ unreadCount: 0 });
  });

  it('pages the list with a cursor', async () => {
    for (let index = 0; index < 3; index += 1) await comment(owner, `@${handleOf(ana.email)} ping ${index}`);
    const first = (await ana.client.send('GET', `${base()}/notifications?limit=2`)).body as NotificationListDto;
    const second = (await ana.client.send(
      'GET',
      `${base()}/notifications?limit=2&cursor=${first.nextCursor}`,
    )).body as NotificationListDto;

    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items.length).toBeGreaterThan(0);
    expect(second.items.some((item) => first.items.some((seen) => seen.id === item.id))).toBe(false);
  });

  it('guards comments by role, plan, body and item', async () => {
    const asViewer = await comment(viewer, 'hello');
    const empty = await comment(owner, '   ');
    const missing = await comment(owner, 'hello', randomUUID());
    const free = await comment(owner, 'hello', itemId, freeId);
    const read = await viewer.client.send('GET', `${base()}/pipeline/${itemId}/comments`);

    expect(asViewer.status).toBe(403);
    expect(empty.status).toBe(422);
    expect(missing.status).toBe(404);
    expect(free.status).toBe(402);
    expect(read.status).toBe(200);
    expect((read.body as PipelineActivityDto[]).length).toBeGreaterThan(0);
  });

  it('keeps notifications private to the workspace', async () => {
    const res = await outsider.client.send('GET', `${base()}/notifications`);

    expect(res.status).toBe(404);
  });
});
