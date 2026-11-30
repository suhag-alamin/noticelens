import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthHarness,
  STRONG_PASSWORD,
  bootAuthApp,
  registerVerified,
  signIn,
  uniqueEmail,
} from './helpers/auth-harness';

describe('brute force and csrf protection', () => {
  let harness: AuthHarness;

  beforeAll(async () => {
    harness = await bootAuthApp();
  });

  afterAll(async () => {
    await harness.close();
  });

  describe('per account lockout', () => {
    it('locks the account after five failures and rejects even the right password', async () => {
      const user = await registerVerified(harness);
      for (let i = 0; i < 5; i += 1) {
        await signIn(user, 'definitely the wrong password', harness.client());
      }

      const res = await signIn(user, user.password, harness.client());

      expect(res.status).toBe(429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('keeps the account usable after four failures', async () => {
      const user = await registerVerified(harness);
      for (let i = 0; i < 4; i += 1) {
        await signIn(user, 'definitely the wrong password', harness.client());
      }

      const res = await signIn(user, user.password, harness.client());

      expect(res.status).toBe(200);
    });

    it('locks regardless of the source address', async () => {
      const user = await registerVerified(harness);
      for (let i = 0; i < 5; i += 1) {
        await signIn(user, 'definitely the wrong password', harness.client());
      }

      const res = await signIn(user, user.password, harness.client('203.0.113.200'));

      expect(res.status).toBe(429);
    });

    it('resets the failure count after a successful login', async () => {
      const user = await registerVerified(harness);
      for (let i = 0; i < 4; i += 1)
        await signIn(user, 'definitely the wrong password', harness.client());
      expect((await signIn(user, user.password, harness.client())).status).toBe(200);

      for (let i = 0; i < 4; i += 1)
        await signIn(user, 'definitely the wrong password', harness.client());

      expect((await signIn(user, user.password, harness.client())).status).toBe(200);
    });

    it('locks an unknown email exactly like a real one', async () => {
      const email = uniqueEmail('ghost');
      const results: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        const res = await harness
          .client()
          .send('POST', '/api/auth/sign-in/email', { body: { email, password: STRONG_PASSWORD } });
        results.push(res.status);
      }

      expect(results.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
      expect(results[5]).toBe(429);
    });

    it('does not lock a different account', async () => {
      const victim = await registerVerified(harness);
      const other = await registerVerified(harness);
      for (let i = 0; i < 5; i += 1)
        await signIn(victim, 'definitely the wrong password', harness.client());

      const res = await signIn(other, other.password, harness.client());

      expect(res.status).toBe(200);
    });
  });

  describe('per IP rate limit', () => {
    it('answers 429 with Retry-After once an address exceeds 20 attempts a minute', async () => {
      const client = harness.client('203.0.113.50');
      const statuses: number[] = [];
      for (let i = 0; i < 22; i += 1) {
        const res = await client.send('POST', '/api/auth/sign-in/email', {
          body: { email: uniqueEmail('spray'), password: STRONG_PASSWORD },
        });
        statuses.push(res.status);
        if (res.status === 429) {
          expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
          expect(res.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
        }
      }

      expect(statuses.slice(0, 20).every((s) => s === 401)).toBe(true);
      expect(statuses.slice(20)).toEqual([429, 429]);
    });

    it('does not throttle a different address', async () => {
      const busy = harness.client('203.0.113.60');
      for (let i = 0; i < 21; i += 1) {
        await busy.send('POST', '/api/auth/sign-in/email', {
          body: { email: uniqueEmail('spray'), password: STRONG_PASSWORD },
        });
      }

      const calm = await harness.client('203.0.113.61').send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('calm'), password: STRONG_PASSWORD },
      });

      expect(calm.status).toBe(401);
    });

    it('shares the budget between sign up, sign in and reset requests', async () => {
      const client = harness.client('203.0.113.70');
      for (let i = 0; i < 20; i += 1) {
        await client.send('POST', '/api/auth/request-password-reset', {
          body: {
            email: uniqueEmail('reset'),
            redirectTo: `${harness.env.APP_URL}/reset-password`,
          },
        });
      }

      const res = await client.send('POST', '/api/auth/sign-up/email', {
        body: { email: uniqueEmail('late'), password: STRONG_PASSWORD, name: 'Late User' },
      });

      expect(res.status).toBe(429);
    });
  });

  describe('csrf', () => {
    it('issues a csrf cookie and the same token in the body', async () => {
      const client = harness.client();

      const res = await client.send('GET', '/api/v1/csrf');

      expect(res.status).toBe(200);
      const cookie = res.setCookies.find((c) => c.startsWith('tl_csrf=')) ?? '';
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).not.toMatch(/HttpOnly/i);
      expect((res.body as { csrfToken: string }).csrfToken).toBe(client.cookie('tl_csrf'));
    });

    it('rejects a state changing auth request without the csrf header', async () => {
      const client = harness.client();
      await client.csrfToken();

      const res = await client.send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('csrf'), password: STRONG_PASSWORD },
        csrf: false,
      });

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    });

    it('rejects a request with no csrf cookie at all', async () => {
      const res = await harness.client().send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('csrf'), password: STRONG_PASSWORD },
        csrf: false,
        headers: { 'x-csrf-token': 'attacker.chosen' },
      });

      expect(res.status).toBe(403);
    });

    it('rejects a forged cookie and header pair', async () => {
      const client = harness.client();
      client.setCookie('tl_csrf', 'forged.value');

      const res = await client.send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('csrf'), password: STRONG_PASSWORD },
        csrf: false,
        headers: { 'x-csrf-token': 'forged.value' },
      });

      expect(res.status).toBe(403);
    });

    it('rejects a state changing api request without the header', async () => {
      const user = await registerVerified(harness);

      const res = await user.client.send('POST', '/api/v1/me/probe', { csrf: false });

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    });

    it('does not require a token for safe methods', async () => {
      const res = await harness.client().send('GET', '/api/v1/health/live');

      expect(res.status).toBe(200);
    });

    it('rejects sign in from an untrusted origin', async () => {
      const client = harness.client();
      await client.csrfToken();

      const res = await client.send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('origin'), password: STRONG_PASSWORD },
        headers: { origin: 'https://evil.example.com' },
      });

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    });

    it('rejects a cross site request flagged by the browser', async () => {
      const client = harness.client();
      await client.csrfToken();

      const res = await client.send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('origin'), password: STRONG_PASSWORD },
        headers: { 'sec-fetch-site': 'cross-site' },
      });

      expect(res.status).toBe(403);
    });

    it('accepts a same origin request that carries the fetch metadata header', async () => {
      const client = harness.client();
      await client.csrfToken();

      const res = await client.send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('origin'), password: STRONG_PASSWORD },
        headers: { 'sec-fetch-site': 'same-origin' },
      });

      expect(res.status).toBe(401);
    });

    it('accepts a request with no origin header when the token is valid', async () => {
      const client = harness.client();
      await client.csrfToken();

      const res = await client.send('POST', '/api/auth/sign-in/email', {
        body: { email: uniqueEmail('origin'), password: STRONG_PASSWORD },
        headers: { origin: '' },
      });

      expect(res.status).toBe(401);
    });
  });
});
