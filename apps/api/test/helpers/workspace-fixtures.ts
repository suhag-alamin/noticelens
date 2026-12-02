import { randomUUID } from 'node:crypto';
import type { MemberRole } from '@noticelens/shared';
import { hashInviteToken } from '../../src/workspaces/invite-token';
import type { AuthHarness } from './auth-harness';

export interface SeededWorkspace {
  id: string;
}

export async function seedWorkspace(
  harness: AuthHarness,
  members: Record<string, MemberRole>,
  planCode: 'free' | 'pro' | 'team' = 'free',
): Promise<SeededWorkspace> {
  const id = randomUUID();
  await harness.admin.query('insert into workspaces (id, name, slug) values ($1, $2, $3)', [
    id,
    'Seeded workspace',
    `seed-${id}`,
  ]);
  await harness.admin.query('insert into subscriptions (workspace_id, plan_code) values ($1, $2)', [
    id,
    planCode,
  ]);
  for (const [userId, role] of Object.entries(members)) {
    await harness.admin.query(
      'insert into memberships (workspace_id, user_id, role) values ($1, $2, $3)',
      [id, userId, role],
    );
  }
  return { id };
}

export async function seedInvite(
  harness: AuthHarness,
  options: { workspaceId: string; email: string; invitedBy: string; role?: MemberRole },
): Promise<{ id: string; token: string }> {
  const token = `seeded-${randomUUID()}-${randomUUID()}`;
  const result = await harness.admin.query<{ id: string }>(
    `insert into invites (workspace_id, email, role, token_hash, invited_by, expires_at)
     values ($1, $2, $3, $4, $5, now() + interval '7 days') returning id`,
    [
      options.workspaceId,
      options.email,
      options.role ?? 'member',
      hashInviteToken(token),
      options.invitedBy,
    ],
  );
  return { id: result.rows[0]?.id ?? '', token };
}
