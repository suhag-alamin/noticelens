import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  type RegisteredUser,
  STRONG_PASSWORD,
  bootAuthApp,
  pathOf,
  registerVerified,
  signIn,
  tokenFromUrl,
} from './helpers/auth-harness';

const NEW_PASSWORD = 'a completely different passphrase 77';

describe('password reset and session invalidation', () => {
  let harness: AuthHarness;

  beforeAll(async () => {
    harness = await bootAuthApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  async function requestReset(user: RegisteredUser): Promise<string> {
    const before = (await harness.emails()).filter(
      (j) => j.template === 'reset-password' && j.to === user.email,
    ).length;
    const res = await harness.client().send('POST', '/api/auth/request-password-reset', {
      body: { email: user.email, redirectTo: `${harness.env.APP_URL}/reset-password` },
    });
    expect(res.status).toBe(200);
    const mail = await harness.waitForEmail('reset-password', user.email, before);
    if (mail.template !== 'reset-password') throw new Error('unexpected template');
    return tokenFromUrl(mail.props.url);
  }

  it('answers a reset request for an unknown email like a known one without sending mail', async () => {
    const user = await registerVerified(harness);
    const known = await harness.client().send('POST', '/api/auth/request-password-reset', {
      body: { email: user.email, redirectTo: `${harness.env.APP_URL}/reset-password` },
    });
    const unknown = await harness.client().send('POST', '/api/auth/request-password-reset', {
      body: {
        email: 'nobody-here@example.com',
        redirectTo: `${harness.env.APP_URL}/reset-password`,
      },
    });

    expect(unknown.status).toBe(known.status);
    expect(Object.keys(unknown.body as object).sort()).toEqual(
      Object.keys(known.body as object).sort(),
    );
    const mails = (await harness.emails()).filter((j) => j.to === 'nobody-here@example.com');
    expect(mails).toHaveLength(0);
  });

  it('resets the password with a valid token and the new password works', async () => {
    const user = await registerVerified(harness);
    const token = await requestReset(user);

    const res = await harness.client().send('POST', '/api/auth/reset-password', {
      body: { newPassword: NEW_PASSWORD, token },
    });

    expect(res.status).toBe(200);
    expect((await signIn(user, NEW_PASSWORD, harness.client())).status).toBe(200);
    expect((await signIn(user, user.password, harness.client())).status).toBe(401);
  });

  it('accepts a reset token only once', async () => {
    const user = await registerVerified(harness);
    const token = await requestReset(user);
    const first = await harness.client().send('POST', '/api/auth/reset-password', {
      body: { newPassword: NEW_PASSWORD, token },
    });

    const second = await harness.client().send('POST', '/api/auth/reset-password', {
      body: { newPassword: 'yet another long passphrase 88', token },
    });

    expect(first.status).toBe(200);
    expect(second.status).toBeGreaterThanOrEqual(400);
    expect((await signIn(user, NEW_PASSWORD, harness.client())).status).toBe(200);
  });

  it('rejects an expired reset token', async () => {
    const user = await registerVerified(harness);
    const token = await requestReset(user);
    await harness.admin.query(`update verification set expires_at = now() - interval '1 minute'`);

    const res = await harness.client().send('POST', '/api/auth/reset-password', {
      body: { newPassword: NEW_PASSWORD, token },
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await signIn(user, user.password, harness.client())).status).toBe(200);
  });

  it('issues reset tokens that live for 30 minutes', async () => {
    const user = await registerVerified(harness);
    await requestReset(user);

    const row = await harness.admin.query<{ minutes: number }>(
      `select extract(epoch from (expires_at - now())) / 60 as minutes
       from verification order by created_at desc limit 1`,
    );

    expect(Number(row.rows[0]?.minutes)).toBeGreaterThan(28);
    expect(Number(row.rows[0]?.minutes)).toBeLessThanOrEqual(30);
  });

  it('stores reset tokens hashed or opaque, never as the email link token itself', async () => {
    const user = await registerVerified(harness);
    const token = await requestReset(user);

    const rows = await harness.admin.query(`select identifier, value from verification`);

    expect(JSON.stringify(rows.rows)).not.toContain(token);
  });

  it('rejects a breached password during reset', async () => {
    const user = await registerVerified(harness);
    const token = await requestReset(user);

    const res = await harness.client().send('POST', '/api/auth/reset-password', {
      body: { newPassword: 'qwertyuiop', token },
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('invalidates every existing session when the password is reset', async () => {
    const user = await registerVerified(harness);
    const second = harness.client();
    await signIn(user, user.password, second);
    expect((await user.client.send('GET', '/api/v1/me')).status).toBe(200);
    const token = await requestReset(user);

    await harness
      .client()
      .send('POST', '/api/auth/reset-password', { body: { newPassword: NEW_PASSWORD, token } });

    expect((await user.client.send('GET', '/api/v1/me')).status).toBe(401);
    expect((await second.send('GET', '/api/v1/me')).status).toBe(401);
  });

  it('invalidates other sessions when the password is changed while signed in', async () => {
    const user = await registerVerified(harness);
    const other = harness.client();
    await signIn(user, user.password, other);

    const res = await user.client.send('POST', '/api/auth/change-password', {
      body: { currentPassword: user.password, newPassword: NEW_PASSWORD },
    });

    expect(res.status).toBe(200);
    expect((await other.send('GET', '/api/v1/me')).status).toBe(401);
    expect((await signIn(user, NEW_PASSWORD, harness.client())).status).toBe(200);
  });

  it('rejects a password change with the wrong current password', async () => {
    const user = await registerVerified(harness);

    const res = await user.client.send('POST', '/api/auth/change-password', {
      body: { currentPassword: 'not my password at all 1', newPassword: NEW_PASSWORD },
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await signIn(user, user.password, harness.client())).status).toBe(200);
  });

  it('signs the user out everywhere', async () => {
    const user = await registerVerified(harness);
    const phone = harness.client();
    const laptop = harness.client();
    await signIn(user, user.password, phone);
    await signIn(user, user.password, laptop);

    const res = await user.client.send('POST', '/api/auth/revoke-sessions');

    expect(res.status).toBe(200);
    for (const client of [user.client, phone, laptop]) {
      expect((await client.send('GET', '/api/v1/me')).status).toBe(401);
    }
    const left = await harness.admin.query(
      'select count(*)::int as n from session where user_id = $1',
      [user.userId],
    );
    expect(left.rows[0].n).toBe(0);
  });

  it('keeps reset link paths addressable', async () => {
    const user = await registerVerified(harness);
    await requestReset(user);
    const mail = (await harness.emails()).find(
      (j) => j.template === 'reset-password' && j.to === user.email,
    );

    expect(mail && 'url' in mail.props ? pathOf(mail.props.url) : '').toContain(
      '/api/auth/reset-password/',
    );
    expect(STRONG_PASSWORD).toBeTruthy();
  });
});
