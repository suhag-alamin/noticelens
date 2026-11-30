import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  type RegisteredUser,
  STRONG_PASSWORD,
  bootAuthApp,
  registerVerified,
  signIn,
  signUp,
  totpFromUri,
  uniqueEmail,
} from './helpers/auth-harness';

const BREACHED = 'qwertyuiop';

describe('auth hardening', () => {
  let harness: AuthHarness;

  beforeAll(async () => {
    harness = await bootAuthApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  async function enableTwoFactor(user: RegisteredUser): Promise<string> {
    const enabled = await user.client.send('POST', '/api/auth/two-factor/enable', {
      body: { password: user.password },
    });
    const { totpURI } = enabled.body as { totpURI: string };
    await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
      body: { code: totpFromUri(totpURI) },
    });
    return totpURI;
  }

  const unverifySessions = (user: RegisteredUser) =>
    harness.admin.query('update session set two_factor_verified_at = null where user_id = $1', [
      user.userId,
    ]);

  describe('sign in does not reveal which emails exist', () => {
    it('answers a breached password the same for known and unknown emails', async () => {
      const user = await registerVerified(harness);

      const known = await signIn(user, BREACHED, harness.client());
      const unknown = await harness.client().send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('ghost'), password: BREACHED },
      });

      expect(unknown.status).toBe(401);
      expect(known.status).toBe(401);
      expect(unknown.body).toEqual(known.body);
    });

    it('counts a correct password on an unverified account toward the lockout', async () => {
      const user = await signUp(harness);
      const statuses: number[] = [];

      for (let i = 0; i < 6; i += 1) {
        statuses.push((await signIn(user, user.password, harness.client())).status);
      }

      expect(statuses.slice(0, 5)).toEqual([403, 403, 403, 403, 403]);
      expect(statuses[5]).toBe(429);
    });
  });

  describe('lockout is atomic', () => {
    it('lets at most five concurrent guesses reach the password check', async () => {
      const user = await registerVerified(harness);

      const results = await Promise.all(
        Array.from({ length: 12 }, () =>
          signIn(user, 'a wrong guess at the password', harness.client()),
        ),
      );

      const guessed = results.filter((r) => r.status === 401).length;
      expect(guessed).toBeLessThanOrEqual(5);
      expect(guessed).toBeGreaterThanOrEqual(1);
      expect(results.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(7);
    });
  });

  describe('sessions that skipped the second factor', () => {
    it('denies api access until a code is verified', async () => {
      const user = await registerVerified(harness);
      await enableTwoFactor(user);
      await unverifySessions(user);

      const res = await user.client.send('GET', '/api/v1/me');

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'TWO_FACTOR_REQUIRED' } });
    });

    it('restores access after the step up code is verified', async () => {
      const user = await registerVerified(harness);
      const uri = await enableTwoFactor(user);
      await unverifySessions(user);

      const stepUp = await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
        body: { code: totpFromUri(uri) },
      });

      expect(stepUp.status).toBe(200);
      expect((await user.client.send('GET', '/api/v1/me')).status).toBe(200);
    });

    it('caps wrong step up codes per user', async () => {
      const user = await registerVerified(harness);
      const uri = await enableTwoFactor(user);
      await unverifySessions(user);
      const statuses: number[] = [];

      for (let i = 0; i < 11; i += 1) {
        const res = await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
          body: { code: '000000' },
        });
        statuses.push(res.status);
        if (i % 9 === 8) await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const correct = await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
        body: { code: totpFromUri(uri) },
      });

      expect(statuses.at(-1)).toBe(429);
      expect(correct.status).toBe(429);
    });

    it('keeps the original session start when stepping up', async () => {
      const user = await registerVerified(harness);
      const uri = await enableTwoFactor(user);
      await harness.admin.query(
        `update session set two_factor_verified_at = null, created_at = now() - interval '20 days' where user_id = $1`,
        [user.userId],
      );

      await user.client.send('POST', '/api/auth/two-factor/verify-totp', {
        body: { code: totpFromUri(uri) },
      });

      const row = await harness.admin.query<{ days: number }>(
        `select extract(epoch from (now() - created_at)) / 86400 as days from session where user_id = $1`,
        [user.userId],
      );
      expect(row.rows).toHaveLength(1);
      expect(Number(row.rows[0]?.days)).toBeGreaterThan(19);
    });
  });

  describe('absolute session lifetime on auth routes', () => {
    it('rejects a session older than 30 days on the auth api and removes it', async () => {
      const user = await registerVerified(harness);
      await harness.admin.query(
        `update session set created_at = now() - interval '31 days', expires_at = now() + interval '6 days' where user_id = $1`,
        [user.userId],
      );

      const res = await user.client.send('POST', '/api/auth/change-password', {
        body: {
          currentPassword: user.password,
          newPassword: 'a completely different passphrase 77',
        },
      });

      expect(res.status).toBe(401);
      const left = await harness.admin.query(
        'select count(*)::int as n from session where user_id = $1',
        [user.userId],
      );
      expect(left.rows[0].n).toBe(0);
    });
  });

  describe('ip rate limit covers every state changing auth route', () => {
    it('limits password confirming endpoints', async () => {
      const client = harness.client('203.0.113.150');
      const statuses: number[] = [];

      for (let i = 0; i < 22; i += 1) {
        const res = await client.send('POST', '/api/auth/two-factor/disable', {
          body: { password: 'x'.repeat(12) },
        });
        statuses.push(res.status);
      }

      expect(statuses.slice(20)).toEqual([429, 429]);
    });

    it('treats addresses in the same ipv6 /64 as one client', async () => {
      const statuses: number[] = [];

      for (let i = 0; i < 22; i += 1) {
        const client = harness.client(`2001:db8:abcd:12:${i.toString(16)}::1`);
        const res = await client.send('POST', '/api/auth/sign-in/email', {
          body: { email: uniqueEmail('v6'), password: STRONG_PASSWORD },
        });
        statuses.push(res.status);
      }

      expect(statuses.slice(20)).toEqual([429, 429]);
    });
  });

  describe('profile fields at sign up', () => {
    it('rejects an oversized name', async () => {
      const res = await harness.client().send('POST', '/api/auth/sign-up/email', {
        body: { email: uniqueEmail('long'), password: STRONG_PASSWORD, name: 'n'.repeat(101) },
      });

      expect(res.status).toBe(400);
    });

    it('rejects a non https image url', async () => {
      const res = await harness.client().send('POST', '/api/auth/sign-up/email', {
        body: {
          email: uniqueEmail('img'),
          password: STRONG_PASSWORD,
          name: 'Ana',
          image: 'javascript:alert(1)',
        },
      });

      expect(res.status).toBe(400);
    });
  });
});
