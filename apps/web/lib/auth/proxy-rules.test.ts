import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE_NAMES, decideProxyAction, hasSessionCookie } from './proxy-rules';

describe('hasSessionCookie', () => {
  it.each(SESSION_COOKIE_NAMES)('detects %s', (name) => {
    expect(hasSessionCookie((n) => (n === name ? 'value' : undefined))).toBe(true);
  });

  it('is false without a session cookie or with an empty one', () => {
    expect(hasSessionCookie(() => undefined)).toBe(false);
    expect(hasSessionCookie(() => '')).toBe(false);
  });
});

describe('decideProxyAction', () => {
  const base = { search: '', hasSession: false };

  it('lets public pages through', () => {
    for (const pathname of [
      '/',
      '/login',
      '/signup',
      '/pricing',
      '/api/auth/get-session',
      '/appendix',
    ]) {
      expect(decideProxyAction({ ...base, pathname })).toEqual({ type: 'next' });
    }
  });

  it.each(['/app', '/app/tenders', '/admin', '/admin/users'])(
    'redirects %s to login without a session',
    (pathname) => {
      expect(decideProxyAction({ ...base, pathname })).toEqual({
        type: 'redirect',
        location: `/login?returnTo=${encodeURIComponent(pathname)}`,
      });
    },
  );

  it('keeps the query string in the return target', () => {
    expect(
      decideProxyAction({ pathname: '/app/tenders', search: '?q=solar&page=2', hasSession: false }),
    ).toEqual({
      type: 'redirect',
      location: `/login?returnTo=${encodeURIComponent('/app/tenders?q=solar&page=2')}`,
    });
  });

  it('lets protected pages through with a session cookie and records the target', () => {
    expect(
      decideProxyAction({ pathname: '/app/pipeline', search: '?a=1', hasSession: true }),
    ).toEqual({
      type: 'next',
      returnTo: '/app/pipeline?a=1',
    });
  });

  it('does not treat lookalike prefixes as protected', () => {
    expect(decideProxyAction({ ...base, pathname: '/application' })).toEqual({ type: 'next' });
    expect(decideProxyAction({ ...base, pathname: '/administrator' })).toEqual({ type: 'next' });
  });
});
