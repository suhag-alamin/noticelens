import { randomUUID } from 'node:crypto';
import { MEMBER_ROLES, type MemberRole } from '@noticelens/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasMinRole } from '../src/workspaces/roles';
import {
  type AuthHarness,
  type RegisteredUser,
  type TestClient,
  type TestResponse,
  bootAuthApp,
  registerVerified,
  uniqueEmail,
} from './helpers/auth-harness';
import { seedInvite, seedWorkspace } from './helpers/workspace-fixtures';

interface Fixture {
  workspaceId: string;
  targetUserId: string;
  inviteId: string;
}

interface Endpoint {
  name: string;
  minRole: MemberRole;
  success: number;
  call(client: TestClient, fixture: Fixture): Promise<TestResponse>;
}

const ENDPOINTS: Endpoint[] = [
  {
    name: 'GET /w/:id',
    minRole: 'viewer',
    success: 200,
    call: (c, f) => c.send('GET', `/api/v1/w/${f.workspaceId}`),
  },
  {
    name: 'PATCH /w/:id',
    minRole: 'admin',
    success: 200,
    call: (c, f) => c.send('PATCH', `/api/v1/w/${f.workspaceId}`, { body: { name: 'Renamed' } }),
  },
  {
    name: 'DELETE /w/:id',
    minRole: 'owner',
    success: 204,
    call: (c, f) => c.send('DELETE', `/api/v1/w/${f.workspaceId}`),
  },
  {
    name: 'GET /w/:id/members',
    minRole: 'viewer',
    success: 200,
    call: (c, f) => c.send('GET', `/api/v1/w/${f.workspaceId}/members`),
  },
  {
    name: 'PATCH /w/:id/members/:userId',
    minRole: 'admin',
    success: 204,
    call: (c, f) =>
      c.send('PATCH', `/api/v1/w/${f.workspaceId}/members/${f.targetUserId}`, {
        body: { role: 'viewer' },
      }),
  },
  {
    name: 'DELETE /w/:id/members/:userId',
    minRole: 'admin',
    success: 204,
    call: (c, f) => c.send('DELETE', `/api/v1/w/${f.workspaceId}/members/${f.targetUserId}`),
  },
  {
    name: 'GET /w/:id/invites',
    minRole: 'admin',
    success: 200,
    call: (c, f) => c.send('GET', `/api/v1/w/${f.workspaceId}/invites`),
  },
  {
    name: 'POST /w/:id/invites',
    minRole: 'admin',
    success: 201,
    call: (c, f) =>
      c.send('POST', `/api/v1/w/${f.workspaceId}/invites`, {
        body: { email: uniqueEmail('invitee'), role: 'member' },
      }),
  },
  {
    name: 'DELETE /w/:id/invites/:inviteId',
    minRole: 'admin',
    success: 204,
    call: (c, f) => c.send('DELETE', `/api/v1/w/${f.workspaceId}/invites/${f.inviteId}`),
  },
];

describe('workspace role matrix', () => {
  let harness: AuthHarness;
  const users = {} as Record<MemberRole | 'target' | 'outsider', RegisteredUser>;

  beforeAll(async () => {
    harness = await bootAuthApp();
    for (const key of [...MEMBER_ROLES, 'target', 'outsider'] as const) {
      users[key] = await registerVerified(harness);
    }
  });

  afterAll(async () => {
    await harness.close();
  });

  async function freshFixture(): Promise<Fixture> {
    const workspace = await seedWorkspace(
      harness,
      {
        [users.owner.userId]: 'owner',
        [users.admin.userId]: 'admin',
        [users.member.userId]: 'member',
        [users.viewer.userId]: 'viewer',
        [users.target.userId]: 'member',
      },
      'team',
    );
    const invite = await seedInvite(harness, {
      workspaceId: workspace.id,
      email: uniqueEmail('pending'),
      invitedBy: users.owner.userId,
    });
    return { workspaceId: workspace.id, targetUserId: users.target.userId, inviteId: invite.id };
  }

  describe.each(ENDPOINTS)('$name', (endpoint) => {
    it.each(MEMBER_ROLES)('as %s', async (role) => {
      const fixture = await freshFixture();
      const allowed = hasMinRole(role, endpoint.minRole);

      const res = await endpoint.call(users[role].client, fixture);

      expect(res.status).toBe(allowed ? endpoint.success : 403);
    });

    it('returns 404 for a user outside the workspace', async () => {
      const fixture = await freshFixture();

      const res = await endpoint.call(users.outsider.client, fixture);

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
    });

    it('returns 401 without a session', async () => {
      const fixture = await freshFixture();

      const res = await endpoint.call(harness.client(), fixture);

      expect(res.status).toBe(401);
    });
  });

  it('returns 404 for an unknown or malformed workspace id', async () => {
    const unknown = await users.owner.client.send('GET', `/api/v1/w/${randomUUID()}`);
    const malformed = await users.owner.client.send('GET', '/api/v1/w/not-a-uuid');

    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
  });

  it('does not leak existence: 404 is identical for missing and foreign workspaces', async () => {
    const fixture = await freshFixture();

    const foreign = await users.outsider.client.send('GET', `/api/v1/w/${fixture.workspaceId}`);
    const missing = await users.outsider.client.send('GET', `/api/v1/w/${randomUUID()}`);

    expect(foreign.status).toBe(missing.status);
    expect(foreign.body).toMatchObject({
      error: {
        code: 'NOT_FOUND',
        message: (missing.body as { error: { message: string } }).error.message,
      },
    });
  });
});
