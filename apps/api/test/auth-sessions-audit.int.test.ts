import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  bootAuthApp,
  registerVerified,
  signIn,
  totpFromUri,
  uniqueEmail,
  STRONG_PASSWORD,
} from './helpers/auth-harness';

describe('session lifetime and audit trail', () => {
  let harness: AuthHarness;

  beforeAll(async () => {
    harness = await bootAuthApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  const auditActions = async (userId: string): Promise<string[]> => {
    const rows = await harness.admin.query<{ action: string }>(
      'select action from audit_events where actor_id = $1 order by created_at',
      [userId],
    );
    return rows.rows.map((r) => r.action);
  };

  it('uses a seven day idle window', async () => {
    const user = await registerVerified(harness);

    const row = await harness.admin.query<{ days: number }>(
      `select extract(epoch from (expires_at - now())) / 86400 as days from session where user_id = $1`,
      [user.userId],
    );

    expect(Number(row.rows[0]?.days)).toBeGreaterThan(6.9);
    expect(Number(row.rows[0]?.days)).toBeLessThanOrEqual(7);
  });

  it('rejects a session idle for more than seven days', async () => {
    const user = await registerVerified(harness);
    await harness.admin.query(
      `update session set expires_at = now() - interval '1 minute' where user_id = $1`,
      [user.userId],
    );

    const res = await user.client.send('GET', '/api/v1/me');

    expect(res.status).toBe(401);
  });

  it('rejects and deletes a session older than 30 days even if it was recently active', async () => {
    const user = await registerVerified(harness);
    await harness.admin.query(
      `update session set created_at = now() - interval '31 days', expires_at = now() + interval '6 days' where user_id = $1`,
      [user.userId],
    );

    const res = await user.client.send('GET', '/api/v1/me');

    expect(res.status).toBe(401);
    const left = await harness.admin.query(
      'select count(*)::int as n from session where user_id = $1',
      [user.userId],
    );
    expect(left.rows[0].n).toBe(0);
  });

  it('still accepts a session that is 29 days old and recently active', async () => {
    const user = await registerVerified(harness);
    await harness.admin.query(
      `update session set created_at = now() - interval '29 days', expires_at = now() + interval '6 days' where user_id = $1`,
      [user.userId],
    );

    const res = await user.client.send('GET', '/api/v1/me');

    expect(res.status).toBe(200);
  });

  it('extends the idle window on activity and refreshes the cookie lifetime', async () => {
    const user = await registerVerified(harness);
    await harness.admin.query(
      `update session set expires_at = now() + interval '3 days', updated_at = now() - interval '2 days' where user_id = $1`,
      [user.userId],
    );

    const res = await user.client.send('GET', '/api/v1/me');

    expect(res.status).toBe(200);
    const row = await harness.admin.query<{ days: number }>(
      `select extract(epoch from (expires_at - now())) / 86400 as days from session where user_id = $1`,
      [user.userId],
    );
    expect(Number(row.rows[0]?.days)).toBeGreaterThan(6.5);
    expect(res.setCookies.some((c) => c.includes('session_token'))).toBe(true);
  });

  it('starts a fresh session on login and drops the session the browser presented', async () => {
    const user = await registerVerified(harness);
    const before = user.client.cookie('tl.session_token');

    const res = await signIn(user);

    expect(res.status).toBe(200);
    expect(user.client.cookie('tl.session_token')).not.toBe(before);
    const sessions = await harness.admin.query(
      'select count(*)::int as n from session where user_id = $1',
      [user.userId],
    );
    expect(sessions.rows[0].n).toBe(1);
  });

  it('records login success and failure', async () => {
    const user = await registerVerified(harness);
    await signIn(user, 'not the right password at all', harness.client());

    const actions = await auditActions(user.userId);

    expect(actions).toContain('auth.login.success');
    expect(actions).toContain('auth.login.failure');
  });

  it('records failures for unknown emails without a workspace and without leaking the email in metadata', async () => {
    const email = uniqueEmail('ghost');
    await harness
      .client()
      .send('POST', '/api/auth/sign-in/email', { body: { email, password: STRONG_PASSWORD } });

    const rows = await harness.admin.query(
      `select actor_id, workspace_id, metadata from audit_events where action = 'auth.login.failure' and metadata::text like $1`,
      [`%${email.split('@')[0]}%`],
    );

    expect(rows.rows).toHaveLength(0);
    const recent = await harness.admin.query(
      `select workspace_id, actor_id from audit_events where action = 'auth.login.failure' and actor_id is null limit 1`,
    );
    expect(recent.rows[0]).toMatchObject({ workspace_id: null, actor_id: null });
  });

  it('stores the client address and user agent on audit rows', async () => {
    const user = await registerVerified(harness);
    const client = harness.client('203.0.113.99');
    await client.send('POST', '/api/auth/sign-in/email', {
      body: { email: user.email, password: user.password },
      headers: { 'user-agent': 'AuditTest/1.0' },
    });

    const row = await harness.admin.query(
      `select host(ip) as ip, user_agent from audit_events where actor_id = $1 and action = 'auth.login.success' order by created_at desc limit 1`,
      [user.userId],
    );

    expect(row.rows[0]).toMatchObject({ ip: '203.0.113.99', user_agent: 'AuditTest/1.0' });
  });

  it('records lockouts', async () => {
    const user = await registerVerified(harness);
    for (let i = 0; i < 5; i += 1)
      await signIn(user, 'not the right password at all', harness.client());

    const actions = await auditActions(user.userId);

    expect(actions.filter((a) => a === 'auth.login.failure')).toHaveLength(5);
    expect(actions).toContain('auth.login.locked');
  });

  it('records two factor enrolment and removal', async () => {
    const user = await registerVerified(harness);
    const enabled = await user.client.send('POST', '/api/auth/two-factor/enable', {
      body: { password: user.password },
    });
    await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
      body: { code: totpFromUri((enabled.body as { totpURI: string }).totpURI) },
    });

    await user.client.send('POST', '/api/auth/two-factor/disable', {
      body: { password: user.password },
    });
    const actions = await auditActions(user.userId);

    expect(actions).toContain('auth.2fa.enabled');
    expect(actions).toContain('auth.2fa.disabled');
  });

  it('records password changes and sign out everywhere', async () => {
    const user = await registerVerified(harness);
    await user.client.send('POST', '/api/auth/change-password', {
      body: { currentPassword: user.password, newPassword: 'a completely different passphrase 77' },
    });
    const again = harness.client();
    await again.send('POST', '/api/auth/sign-in/email', {
      body: { email: user.email, password: 'a completely different passphrase 77' },
    });
    await again.send('POST', '/api/auth/revoke-sessions');

    const actions = await auditActions(user.userId);

    expect(actions).toContain('auth.password.changed');
    expect(actions).toContain('auth.signout_all');
  });

  it('never writes secrets into audit metadata', async () => {
    const user = await registerVerified(harness);
    await signIn(user, 'not the right password at all', harness.client());

    const rows = await harness.admin.query(
      `select metadata::text as m from audit_events where actor_id = $1`,
      [user.userId],
    );
    const all = rows.rows.map((r) => r.m).join(' ');

    expect(all).not.toContain(user.password);
    expect(all).not.toContain('not the right password at all');
  });
});
