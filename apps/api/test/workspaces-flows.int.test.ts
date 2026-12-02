import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
  totpFromUri,
  uniqueEmail,
} from './helpers/auth-harness';
import { seedInvite, seedWorkspace } from './helpers/workspace-fixtures';

const WORKSPACE_PAYLOAD = { name: 'Nordlicht Digital', country: 'DE', teamSize: '5-15' };

function tokenFromInviteUrl(url: string): string {
  return new URL(url).pathname.split('/').pop() ?? '';
}

describe('workspaces, members, invites and audit', () => {
  let harness: AuthHarness;
  let owner: RegisteredUser;
  let workspaceId: string;

  beforeAll(async () => {
    harness = await bootAuthApp();
    owner = await registerVerified(harness);
    const res = await owner.client.send('POST', '/api/v1/workspaces', { body: WORKSPACE_PAYLOAD });
    expect(res.status).toBe(201);
    workspaceId = (res.body as { id: string }).id;
    await harness.admin.query(
      "update subscriptions set plan_code = 'team' where workspace_id = $1",
      [workspaceId],
    );
  });

  afterAll(async () => {
    await harness.close();
  });

  async function inviteAndGetToken(email: string, role = 'member'): Promise<string> {
    const before = (await harness.emails()).filter(
      (job) => job.template === 'invite' && job.to === email,
    ).length;
    const res = await owner.client.send('POST', `/api/v1/w/${workspaceId}/invites`, {
      body: { email, role },
    });
    expect(res.status).toBe(201);
    const mail = await harness.waitForEmail('invite', email, before);
    if (mail.template !== 'invite') throw new Error('unexpected template');
    return tokenFromInviteUrl(mail.props.url);
  }

  async function memberRole(userId: string): Promise<string | undefined> {
    const row = await harness.admin.query<{ role: string }>(
      'select role from memberships where workspace_id = $1 and user_id = $2',
      [workspaceId, userId],
    );
    return row.rows[0]?.role;
  }

  describe('workspace lifecycle', () => {
    it('creates a workspace with the caller as owner and a free subscription', async () => {
      const created = await owner.client.send('POST', '/api/v1/workspaces', {
        body: WORKSPACE_PAYLOAD,
      });
      const freshId = (created.body as { id: string }).id;

      const res = await owner.client.send('GET', `/api/v1/w/${freshId}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: freshId,
        name: 'Nordlicht Digital',
        country: 'DE',
        plan: 'free',
        role: 'owner',
      });
    });

    it('rejects an invalid create payload with 422', async () => {
      const res = await owner.client.send('POST', '/api/v1/workspaces', {
        body: { name: 'x', country: 'DEU', teamSize: 'huge' },
      });

      expect(res.status).toBe(422);
    });

    it('lists the new workspace in /me and hides it once deleted', async () => {
      const temp = await owner.client.send('POST', '/api/v1/workspaces', {
        body: { ...WORKSPACE_PAYLOAD, name: 'Short lived' },
      });
      const tempId = (temp.body as { id: string }).id;
      const listed = await owner.client.send('GET', '/api/v1/me');
      expect(JSON.stringify(listed.body)).toContain(tempId);

      const removed = await owner.client.send('DELETE', `/api/v1/w/${tempId}`);
      const after = await owner.client.send('GET', '/api/v1/me');
      const gone = await owner.client.send('GET', `/api/v1/w/${tempId}`);

      expect(removed.status).toBe(204);
      expect(JSON.stringify(after.body)).not.toContain(tempId);
      expect(gone.status).toBe(404);
    });

    it('never takes the workspace from the request body', async () => {
      const other = await registerVerified(harness);
      const otherWs = await other.client.send('POST', '/api/v1/workspaces', {
        body: WORKSPACE_PAYLOAD,
      });
      const otherId = (otherWs.body as { id: string }).id;

      await owner.client.send('PATCH', `/api/v1/w/${workspaceId}`, {
        body: { name: 'Still mine', workspaceId: otherId },
      });

      const untouched = await other.client.send('GET', `/api/v1/w/${otherId}`);
      expect(untouched.body).toMatchObject({ name: 'Nordlicht Digital' });
    });
  });

  describe('invites', () => {
    it('lets an invited user preview and accept once, then refuses reuse', async () => {
      const invitee = await registerVerified(harness);
      const token = await inviteAndGetToken(invitee.email, 'viewer');

      const preview = await harness.client().send('GET', `/api/v1/invites/${token}`);
      const accepted = await invitee.client.send('POST', `/api/v1/invites/${token}/accept`);
      const reused = await invitee.client.send('POST', `/api/v1/invites/${token}/accept`);

      expect(preview.status).toBe(200);
      expect(preview.body).toMatchObject({
        workspaceName: expect.any(String),
        email: invitee.email,
        role: 'viewer',
      });
      expect(accepted.status).toBe(200);
      expect(await memberRole(invitee.userId)).toBe('viewer');
      expect(reused.status).toBe(400);
      expect(reused.body).toMatchObject({ error: { code: 'INVITE_INVALID' } });
    });

    it('stores only a hash of the token', async () => {
      const invitee = await registerVerified(harness);
      const token = await inviteAndGetToken(invitee.email);

      const rows = await harness.admin.query('select token_hash from invites where email = $1', [
        invitee.email,
      ]);

      expect(JSON.stringify(rows.rows)).not.toContain(token);
    });

    it('refuses an invite accepted by a different email', async () => {
      const intended = await registerVerified(harness);
      const stranger = await registerVerified(harness);
      const token = await inviteAndGetToken(intended.email);

      const res = await stranger.client.send('POST', `/api/v1/invites/${token}/accept`);

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'INVITE_INVALID' } });
      expect(await memberRole(stranger.userId)).toBeUndefined();
      const stillUsable = await intended.client.send('POST', `/api/v1/invites/${token}/accept`);
      expect(stillUsable.status).toBe(200);
    });

    it('requires a session to accept', async () => {
      const invitee = await registerVerified(harness);
      const token = await inviteAndGetToken(invitee.email);

      const res = await harness.client().send('POST', `/api/v1/invites/${token}/accept`);

      expect(res.status).toBe(401);
    });

    it('refuses an expired invite', async () => {
      const invitee = await registerVerified(harness);
      const token = await inviteAndGetToken(invitee.email);
      await harness.admin.query(
        "update invites set expires_at = now() - interval '1 minute' where email = $1",
        [invitee.email],
      );

      const preview = await harness.client().send('GET', `/api/v1/invites/${token}`);
      const accept = await invitee.client.send('POST', `/api/v1/invites/${token}/accept`);

      expect(preview.status).toBe(400);
      expect(accept.status).toBe(400);
    });

    it('refuses a revoked invite', async () => {
      const invitee = await registerVerified(harness);
      const token = await inviteAndGetToken(invitee.email);
      const listed = await owner.client.send('GET', `/api/v1/w/${workspaceId}/invites`);
      const invite = (listed.body as { items: { id: string; email: string }[] }).items.find(
        (item) => item.email === invitee.email,
      );

      const revoked = await owner.client.send(
        'DELETE',
        `/api/v1/w/${workspaceId}/invites/${invite?.id}`,
      );
      const accept = await invitee.client.send('POST', `/api/v1/invites/${token}/accept`);

      expect(revoked.status).toBe(204);
      expect(accept.status).toBe(400);
    });

    it('refuses an unknown token', async () => {
      const res = await harness.client().send('GET', `/api/v1/invites/${'x'.repeat(43)}`);

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'INVITE_INVALID' } });
    });

    it('replaces an earlier pending invite for the same email', async () => {
      const invitee = await registerVerified(harness);
      const first = await inviteAndGetToken(invitee.email);
      const second = await inviteAndGetToken(invitee.email);

      const old = await invitee.client.send('POST', `/api/v1/invites/${first}/accept`);
      const fresh = await invitee.client.send('POST', `/api/v1/invites/${second}/accept`);

      expect(old.status).toBe(400);
      expect(fresh.status).toBe(200);
    });

    it('refuses to invite someone who is already a member', async () => {
      const res = await owner.client.send('POST', `/api/v1/w/${workspaceId}/invites`, {
        body: { email: owner.email, role: 'member' },
      });

      expect(res.status).toBe(409);
    });

    it('never allows inviting as owner', async () => {
      const res = await owner.client.send('POST', `/api/v1/w/${workspaceId}/invites`, {
        body: { email: uniqueEmail('x'), role: 'owner' },
      });

      expect(res.status).toBe(422);
    });
  });

  describe('membership rules', () => {
    async function fixture(roles: Record<string, 'owner' | 'admin' | 'member' | 'viewer'>) {
      const created: Record<string, RegisteredUser> = {};
      const members: Record<string, 'owner' | 'admin' | 'member' | 'viewer'> = {};
      for (const [name, role] of Object.entries(roles)) {
        created[name] = await registerVerified(harness);
        members[created[name]?.userId ?? ''] = role;
      }
      const ws = await seedWorkspace(harness, members, 'team');
      return { users: created, workspaceId: ws.id };
    }

    it('does not let an admin remove an owner', async () => {
      const f = await fixture({ owner: 'owner', admin: 'admin' });

      const res = await f.users['admin']?.client.send(
        'DELETE',
        `/api/v1/w/${f.workspaceId}/members/${f.users['owner']?.userId}`,
      );

      expect(res?.status).toBe(403);
    });

    it('does not let an owner be removed by another owner', async () => {
      const f = await fixture({ one: 'owner', two: 'owner' });

      const res = await f.users['one']?.client.send(
        'DELETE',
        `/api/v1/w/${f.workspaceId}/members/${f.users['two']?.userId}`,
      );

      expect(res?.status).toBe(403);
    });

    it('does not let the last owner leave, but lets one of two owners leave', async () => {
      const solo = await fixture({ owner: 'owner', member: 'member' });
      const pair = await fixture({ one: 'owner', two: 'owner' });

      const blocked = await solo.users['owner']?.client.send(
        'DELETE',
        `/api/v1/w/${solo.workspaceId}/members/${solo.users['owner']?.userId}`,
      );
      const allowed = await pair.users['one']?.client.send(
        'DELETE',
        `/api/v1/w/${pair.workspaceId}/members/${pair.users['one']?.userId}`,
      );

      expect(blocked?.status).toBe(409);
      expect(allowed?.status).toBe(204);
    });

    it('never leaves a workspace without an owner when two owners remove each other at once', async () => {
      const f = await fixture({ one: 'owner', two: 'owner' });
      const one = f.users['one'];
      const two = f.users['two'];

      const results = await Promise.all([
        one?.client.send('PATCH', `/api/v1/w/${f.workspaceId}/members/${two?.userId}`, {
          body: { role: 'member' },
        }),
        two?.client.send('PATCH', `/api/v1/w/${f.workspaceId}/members/${one?.userId}`, {
          body: { role: 'member' },
        }),
      ]);

      const owners = await harness.admin.query<{ n: number }>(
        "select count(*)::int as n from memberships where workspace_id = $1 and role = 'owner'",
        [f.workspaceId],
      );
      expect(owners.rows[0]?.n).toBeGreaterThanOrEqual(1);
      expect(results.filter((res) => res?.status === 204)).toHaveLength(1);
    });

    it('answers a concurrent double accept with success and a clean conflict, never a 500', async () => {
      const invitee = await registerVerified(harness);
      const token = await inviteAndGetToken(invitee.email);

      const results = await Promise.all([
        invitee.client.send('POST', `/api/v1/invites/${token}/accept`),
        invitee.client.send('POST', `/api/v1/invites/${token}/accept`),
      ]);

      expect(results.map((res) => res.status).sort()).not.toContain(500);
      expect(results.some((res) => res.status === 200)).toBe(true);
    });

    it('rejects a malformed cursor with 422', async () => {
      const res = await owner.client.send(
        'GET',
        `/api/v1/w/${workspaceId}/invites?cursor=not-a-uuid`,
      );

      expect(res.status).toBe(422);
    });

    it('lets any member leave on their own', async () => {
      const f = await fixture({ owner: 'owner', viewer: 'viewer' });

      const res = await f.users['viewer']?.client.send(
        'DELETE',
        `/api/v1/w/${f.workspaceId}/members/${f.users['viewer']?.userId}`,
      );

      expect(res?.status).toBe(204);
    });

    it('does not let a viewer remove someone else', async () => {
      const f = await fixture({ owner: 'owner', viewer: 'viewer' });

      const res = await f.users['viewer']?.client.send(
        'DELETE',
        `/api/v1/w/${f.workspaceId}/members/${f.users['owner']?.userId}`,
      );

      expect(res?.status).toBe(403);
    });

    it('does not let an admin grant the owner role', async () => {
      const f = await fixture({ owner: 'owner', admin: 'admin', member: 'member' });

      const res = await f.users['admin']?.client.send(
        'PATCH',
        `/api/v1/w/${f.workspaceId}/members/${f.users['member']?.userId}`,
        { body: { role: 'owner' } },
      );

      expect(res?.status).toBe(403);
    });

    it('does not let an admin demote an owner', async () => {
      const f = await fixture({ one: 'owner', two: 'owner', admin: 'admin' });

      const res = await f.users['admin']?.client.send(
        'PATCH',
        `/api/v1/w/${f.workspaceId}/members/${f.users['two']?.userId}`,
        { body: { role: 'member' } },
      );

      expect(res?.status).toBe(403);
    });

    it('does not let the last owner be demoted', async () => {
      const f = await fixture({ owner: 'owner' });

      const res = await f.users['owner']?.client.send(
        'PATCH',
        `/api/v1/w/${f.workspaceId}/members/${f.users['owner']?.userId}`,
        { body: { role: 'admin' } },
      );

      expect(res?.status).toBe(409);
    });

    it('lets an owner promote a member to owner', async () => {
      const f = await fixture({ owner: 'owner', member: 'member' });

      const res = await f.users['owner']?.client.send(
        'PATCH',
        `/api/v1/w/${f.workspaceId}/members/${f.users['member']?.userId}`,
        { body: { role: 'owner' } },
      );

      expect(res?.status).toBe(204);
    });

    it('returns 404 when changing the role of a non-member', async () => {
      const f = await fixture({ owner: 'owner' });

      const res = await f.users['owner']?.client.send(
        'PATCH',
        `/api/v1/w/${f.workspaceId}/members/${randomUUID()}`,
        { body: { role: 'viewer' } },
      );

      expect(res?.status).toBe(404);
    });

    it('pages the member list with a cursor', async () => {
      const f = await fixture({ owner: 'owner', a: 'member', b: 'member' });

      const first = await f.users['owner']?.client.send(
        'GET',
        `/api/v1/w/${f.workspaceId}/members?limit=2`,
      );
      const page = first?.body as { items: unknown[]; nextCursor: string | null };
      const second = await f.users['owner']?.client.send(
        'GET',
        `/api/v1/w/${f.workspaceId}/members?limit=2&cursor=${page.nextCursor}`,
      );

      expect(page.items).toHaveLength(2);
      expect(page.nextCursor).not.toBeNull();
      expect((second?.body as { items: unknown[] }).items).toHaveLength(1);
    });
  });

  describe('audit', () => {
    async function actions(): Promise<string[]> {
      const rows = await harness.admin.query<{ action: string }>(
        'select action from audit_events where workspace_id = $1',
        [workspaceId],
      );
      return rows.rows.map((row) => row.action);
    }

    it('records workspace, invite and member events for the workspace', async () => {
      const invitee = await registerVerified(harness);
      const token = await inviteAndGetToken(invitee.email);
      await invitee.client.send('POST', `/api/v1/invites/${token}/accept`);
      await owner.client.send('PATCH', `/api/v1/w/${workspaceId}/members/${invitee.userId}`, {
        body: { role: 'admin' },
      });
      await owner.client.send('DELETE', `/api/v1/w/${workspaceId}/members/${invitee.userId}`);

      const recorded = await actions();

      expect(recorded).toEqual(
        expect.arrayContaining([
          'workspace.created',
          'invite.created',
          'invite.accepted',
          'member.role_changed',
          'member.removed',
        ]),
      );
    });

    it('does not expose the audit endpoint to non-admins', async () => {
      const res = await owner.client.send('GET', '/api/v1/admin/audit');

      expect(res.status).toBe(403);
    });

    it('lets a platform admin with 2FA filter the audit log', async () => {
      const admin = await registerVerified(harness);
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

      const all = await admin.client.send('GET', '/api/v1/admin/audit?limit=100');
      const filtered = await admin.client.send(
        'GET',
        `/api/v1/admin/audit?action=workspace.created&actor=${encodeURIComponent(owner.email)}`,
      );
      const badLimit = await admin.client.send('GET', '/api/v1/admin/audit?limit=1000');

      const allItems = (all.body as { items: { action: string }[] }).items;
      const filteredItems = (filtered.body as { items: { action: string; actor: string }[] }).items;
      expect(all.status).toBe(200);
      expect(allItems.some((item) => item.action === 'workspace.created')).toBe(true);
      expect(filteredItems.length).toBeGreaterThan(0);
      expect(filteredItems.every((item) => item.action === 'workspace.created')).toBe(true);
      expect(filteredItems.every((item) => item.actor === owner.email)).toBe(true);
      expect(badLimit.status).toBe(422);
    });
  });

  it('keeps seeded invites usable through find_invite', async () => {
    const invitee = await registerVerified(harness);
    const seeded = await seedInvite(harness, {
      workspaceId,
      email: invitee.email,
      invitedBy: owner.userId,
    });

    const res = await invitee.client.send('POST', `/api/v1/invites/${seeded.token}/accept`);

    expect(res.status).toBe(200);
  });
});
