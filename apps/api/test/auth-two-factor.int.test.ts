import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
  signIn,
  totpFromUri,
} from './helpers/auth-harness';

interface EnableBody {
  totpURI: string;
  backupCodes: string[];
}

describe('two factor authentication and admin access', () => {
  let harness: AuthHarness;

  beforeAll(async () => {
    harness = await bootAuthApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  async function enableTwoFactor(user: RegisteredUser): Promise<EnableBody> {
    const enabled = await user.client.send('POST', '/api/auth/two-factor/enable', {
      body: { password: user.password },
    });
    expect(enabled.status).toBe(200);
    const body = enabled.body as EnableBody;
    const verified = await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
      body: { code: totpFromUri(body.totpURI) },
    });
    expect(verified.status).toBe(200);
    return body;
  }

  async function makeAdmin(user: RegisteredUser): Promise<void> {
    await harness.admin.query('update users set is_platform_admin = true where id = $1', [
      user.userId,
    ]);
  }

  it('returns ten backup codes and a totp uri when enabling', async () => {
    const user = await registerVerified(harness);

    const res = await user.client.send('POST', '/api/auth/two-factor/enable', {
      body: { password: user.password },
    });

    expect(res.status).toBe(200);
    const body = res.body as EnableBody;
    expect(body.backupCodes).toHaveLength(10);
    expect(body.totpURI).toMatch(/^otpauth:\/\/totp\//);
  });

  it('requires the password to start enrolment', async () => {
    const user = await registerVerified(harness);

    const res = await user.client.send('POST', '/api/auth/two-factor/enable', {
      body: { password: 'wrong password here' },
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('stores backup codes and the secret encrypted, not in plain text', async () => {
    const user = await registerVerified(harness);
    const body = await enableTwoFactor(user);

    const row = await harness.admin.query(
      'select secret, backup_codes from two_factor where user_id = $1',
      [user.userId],
    );
    const stored = JSON.stringify(row.rows[0]);

    expect(stored).not.toContain(new URL(body.totpURI).searchParams.get('secret'));
    for (const code of body.backupCodes) expect(stored).not.toContain(code);
  });

  it('turns two factor on after the first valid code and keeps the session', async () => {
    const user = await registerVerified(harness);

    await enableTwoFactor(user);

    const me = await user.client.send('GET', '/api/v1/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ user: { twoFactorEnabled: true } });
  });

  it('rotates the session token when two factor is turned on', async () => {
    const user = await registerVerified(harness);
    const before = user.client.cookie('tl.session_token');

    await enableTwoFactor(user);

    expect(user.client.cookie('tl.session_token')).toBeDefined();
    expect(user.client.cookie('tl.session_token')).not.toBe(before);
  });

  it('asks for a second factor at login and issues no session before it', async () => {
    const user = await registerVerified(harness);
    await enableTwoFactor(user);
    const fresh = harness.client();

    const res = await signIn(user, user.password, fresh);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ twoFactorRedirect: true });
    expect(fresh.cookie('tl.session_token')).toBeUndefined();
    expect((await fresh.send('GET', '/api/v1/me')).status).toBe(401);
  });

  it('completes login with a valid code and marks the session two factor verified', async () => {
    const user = await registerVerified(harness);
    const { totpURI } = await enableTwoFactor(user);
    const fresh = harness.client();
    await signIn(user, user.password, fresh);

    const res = await fresh.send('POST', '/api/auth/two-factor/verify-totp', {
      body: { code: totpFromUri(totpURI) },
    });

    expect(res.status).toBe(200);
    expect((await fresh.send('GET', '/api/v1/me')).status).toBe(200);
    const row = await harness.admin.query(
      'select count(*)::int as n from session where user_id = $1 and two_factor_verified_at is not null',
      [user.userId],
    );
    expect(row.rows[0].n).toBeGreaterThanOrEqual(1);
  });

  it('rejects a wrong code during the challenge', async () => {
    const user = await registerVerified(harness);
    await enableTwoFactor(user);
    const fresh = harness.client();
    await signIn(user, user.password, fresh);

    const res = await fresh.send('POST', '/api/auth/two-factor/verify-totp', {
      body: { code: '000000' },
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await fresh.send('GET', '/api/v1/me')).status).toBe(401);
  });

  it('accepts each backup code once', async () => {
    const user = await registerVerified(harness);
    const { backupCodes } = await enableTwoFactor(user);
    const code = backupCodes[0] ?? '';

    const first = harness.client();
    await signIn(user, user.password, first);
    const ok = await first.send('POST', '/api/auth/two-factor/verify-backup-code', {
      body: { code },
    });

    const second = harness.client();
    await signIn(user, user.password, second);
    const reused = await second.send('POST', '/api/auth/two-factor/verify-backup-code', {
      body: { code },
    });

    expect(ok.status).toBe(200);
    expect(reused.status).toBeGreaterThanOrEqual(400);
  });

  describe('platform admin routes', () => {
    it('rejects an anonymous request', async () => {
      const res = await harness.client().send('GET', '/api/v1/admin/me');

      expect(res.status).toBe(401);
    });

    it('rejects a normal user', async () => {
      const user = await registerVerified(harness);

      const res = await user.client.send('GET', '/api/v1/admin/me');

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    });

    it('rejects an admin who has not set up two factor', async () => {
      const user = await registerVerified(harness);
      await makeAdmin(user);

      const res = await user.client.send('GET', '/api/v1/admin/me');

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'TWO_FACTOR_REQUIRED' } });
    });

    it('rejects an admin whose session was not two factor verified', async () => {
      const user = await registerVerified(harness);
      await enableTwoFactor(user);
      await makeAdmin(user);
      await harness.admin.query(
        'update session set two_factor_verified_at = null where user_id = $1',
        [user.userId],
      );

      const res = await user.client.send('GET', '/api/v1/admin/me');

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'TWO_FACTOR_REQUIRED' } });
    });

    it('allows an admin with a two factor verified session', async () => {
      const user = await registerVerified(harness);
      await enableTwoFactor(user);
      await makeAdmin(user);

      const res = await user.client.send('GET', '/api/v1/admin/me');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ user: { id: user.userId, isPlatformAdmin: true } });
    });

    it('lets an admin step up an existing session by verifying a code', async () => {
      const user = await registerVerified(harness);
      const { totpURI } = await enableTwoFactor(user);
      await makeAdmin(user);
      await harness.admin.query(
        'update session set two_factor_verified_at = null where user_id = $1',
        [user.userId],
      );

      const stepUp = await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
        body: { code: totpFromUri(totpURI) },
      });
      const res = await user.client.send('GET', '/api/v1/admin/me');

      expect(stepUp.status).toBe(200);
      expect(res.status).toBe(200);
    });

    it('does not trust the admin flag from a client controlled field', async () => {
      const user = await registerVerified(harness);
      await enableTwoFactor(user);

      const res = await user.client.send('POST', '/api/auth/update-user', {
        body: { isPlatformAdmin: true, name: 'Ana' },
      });
      const admin = await user.client.send('GET', '/api/v1/admin/me');

      expect(res.status).toBeLessThan(500);
      expect(admin.status).toBe(403);
    });
  });
});
