import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  STRONG_PASSWORD,
  bootAuthApp,
  registerVerified,
  signIn,
  signUp,
  uniqueEmail,
  verifyEmail,
} from './helpers/auth-harness';

describe('sign up, verification and login', () => {
  let harness: AuthHarness;

  beforeAll(async () => {
    harness = await bootAuthApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  it('creates the user, personal workspace, owner membership and free subscription in one go', async () => {
    const user = await signUp(harness, { name: 'Ana Krause' });

    const profile = await harness.admin.query(
      'select id, email, name, is_platform_admin from users where id = $1',
      [user.userId],
    );
    const membership = await harness.admin.query(
      `select m.role, w.name, w.slug, s.plan_code, s.status
       from memberships m
       join workspaces w on w.id = m.workspace_id
       join subscriptions s on s.workspace_id = w.id
       where m.user_id = $1`,
      [user.userId],
    );

    expect(profile.rows).toHaveLength(1);
    expect(profile.rows[0]).toMatchObject({ email: user.email, is_platform_admin: false });
    expect(membership.rows).toHaveLength(1);
    expect(membership.rows[0]).toMatchObject({
      role: 'owner',
      plan_code: 'free',
      status: 'active',
    });
    expect(membership.rows[0].slug).toMatch(/^[a-z0-9-]+$/);
  });

  it('gives two users with the same name different workspace slugs', async () => {
    const a = await signUp(harness, { name: 'Same Name' });
    const b = await signUp(harness, { name: 'Same Name' });

    const slugs = await harness.admin.query(
      'select w.slug from memberships m join workspaces w on w.id = m.workspace_id where m.user_id = any($1)',
      [[a.userId, b.userId]],
    );

    expect(new Set(slugs.rows.map((r) => r.slug)).size).toBe(2);
  });

  it('queues the verification email instead of sending inline', async () => {
    const user = await signUp(harness);

    const mail = await harness.waitForEmail('verify-email', user.email);

    expect(mail.template).toBe('verify-email');
    expect(mail.jobKey).toMatch(/^verify-/);
    expect(JSON.stringify(mail)).toContain('/api/auth/verify-email');
  });

  it('blocks login until the email is verified, then allows it', async () => {
    const user = await signUp(harness);

    const blocked = await signIn(user);
    expect(blocked.status).toBe(403);
    expect(blocked.setCookies.some((c) => c.startsWith('tl.session_token'))).toBe(false);

    await verifyEmail(harness, user);
    const ok = await signIn(user);

    expect(ok.status).toBe(200);
    expect(ok.setCookies.some((c) => c.includes('session_token'))).toBe(true);
  });

  it('returns the same response for a wrong password and an unknown email', async () => {
    const user = await registerVerified(harness);
    const stranger = harness.client();

    const wrongPassword = await signIn(user, 'not the right password at all', harness.client());
    const unknownEmail = await stranger.send('POST', '/api/auth/sign-in/email', {
      body: { email: uniqueEmail('ghost'), password: 'not the right password at all' },
    });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(JSON.stringify(wrongPassword.body)).toMatch(/invalid email or password/i);
  });

  it('does not reveal whether an email is already registered at sign up', async () => {
    const existing = await registerVerified(harness);
    const first = harness.client();

    const duplicate = await first.send('POST', '/api/auth/sign-up/email', {
      body: { email: existing.email, password: STRONG_PASSWORD, name: 'Someone Else' },
    });
    const fresh = await harness.client().send('POST', '/api/auth/sign-up/email', {
      body: { email: uniqueEmail('fresh'), password: STRONG_PASSWORD, name: 'Someone Else' },
    });

    expect(duplicate.status).toBe(fresh.status);
    expect(Object.keys(duplicate.body as object).sort()).toEqual(
      Object.keys(fresh.body as object).sort(),
    );
  });

  it.each([
    ['too short', 'short-pw1'],
    ['too long', 'a'.repeat(129)],
    ['in the breached list', '1234567890'],
    ['in the breached list with different case', 'QwertyUiop'],
  ])('rejects a password that is %s', async (_label, password) => {
    const res = await harness.client().send('POST', '/api/auth/sign-up/email', {
      body: { email: uniqueEmail('weak'), password, name: 'Weak Pass' },
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    const count = await harness.admin.query(
      'select count(*)::int as n from "user" where email like $1',
      ['weak-%'],
    );
    expect(count.rows[0].n).toBe(0);
  });

  it('stores the password as an argon2id hash', async () => {
    const user = await signUp(harness);

    const row = await harness.admin.query(
      `select password from account where user_id = $1 and provider_id = 'credential'`,
      [user.userId],
    );

    expect(row.rows[0].password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('sets the session cookie HttpOnly with SameSite=Lax', async () => {
    const user = await signUp(harness);
    await verifyEmail(harness, user);

    const res = await signIn(user);
    const session = res.setCookies.find((c) => c.includes('session_token')) ?? '';

    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Lax/i);
    expect(session).toMatch(/Path=\//);
  });

  it('marks the session cookie Secure when the app is served over https', async () => {
    const secure = await bootAuthApp({ APP_URL: 'https://noticelens.example.com' });
    try {
      const email = uniqueEmail('secure');
      const client = secure.client();
      await client.send('POST', '/api/auth/sign-up/email', {
        body: { email, password: STRONG_PASSWORD, name: 'Sec User' },
        headers: { origin: 'https://noticelens.example.com' },
      });
      const mail = await secure.waitForEmail('verify-email', email);
      if (mail.template !== 'verify-email') throw new Error('unexpected template');
      await client.send('GET', new URL(mail.props.url).pathname + new URL(mail.props.url).search, {
        headers: { origin: 'https://noticelens.example.com' },
      });
      const res = await client.send('POST', '/api/auth/sign-in/email', {
        body: { email, password: STRONG_PASSWORD },
        headers: { origin: 'https://noticelens.example.com' },
      });
      const session = res.setCookies.find((c) => c.includes('session_token')) ?? '';

      expect(session).toMatch(/Secure/i);
      expect(session).toMatch(/HttpOnly/i);
    } finally {
      await secure.close();
    }
  });

  it('returns the profile and memberships for the signed in user', async () => {
    const user = await registerVerified(harness);

    const me = await user.client.send('GET', '/api/v1/me');

    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({
      user: {
        id: user.userId,
        email: user.email,
        emailVerified: true,
        isPlatformAdmin: false,
        twoFactorEnabled: false,
      },
      memberships: [{ role: 'owner' }],
    });
    expect(JSON.stringify(me.body)).not.toMatch(/password|token|secret/i);
  });

  it('rejects /me without a session using the error envelope', async () => {
    const res = await harness.client().send('GET', '/api/v1/me');

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({
      error: { code: 'UNAUTHENTICATED', requestId: expect.any(String) },
    });
  });

  it('rejects /me when the email is no longer verified', async () => {
    const user = await registerVerified(harness);
    await harness.admin.query('update "user" set email_verified = false where id = $1', [
      user.userId,
    ]);

    const res = await user.client.send('GET', '/api/v1/me');

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: { code: 'EMAIL_NOT_VERIFIED' } });
  });

  it('offers google sign in through the configured provider', async () => {
    const res = await harness.client().send('POST', '/api/auth/sign-in/social', {
      body: { provider: 'google', callbackURL: `${harness.env.APP_URL}/app` },
    });

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).toContain('accounts.google.com');
    expect(JSON.stringify(res.body)).toContain('test-google-client-id');
  });
});
