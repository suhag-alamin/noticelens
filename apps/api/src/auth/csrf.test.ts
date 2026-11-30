import { describe, expect, it } from 'vitest';
import { CSRF_COOKIE, CSRF_HEADER, isCsrfExempt, issueCsrfToken, verifyCsrf } from './csrf';

const SECRET = 'a'.repeat(32);

describe('csrf token', () => {
  it('accepts a matching cookie and header', () => {
    const token = issueCsrfToken(SECRET);

    expect(verifyCsrf({ cookie: token, header: token, secret: SECRET })).toBe(true);
  });

  it('rejects a missing cookie or header', () => {
    const token = issueCsrfToken(SECRET);

    expect(verifyCsrf({ cookie: undefined, header: token, secret: SECRET })).toBe(false);
    expect(verifyCsrf({ cookie: token, header: undefined, secret: SECRET })).toBe(false);
    expect(verifyCsrf({ cookie: '', header: '', secret: SECRET })).toBe(false);
  });

  it('rejects a header that differs from the cookie', () => {
    expect(
      verifyCsrf({
        cookie: issueCsrfToken(SECRET),
        header: issueCsrfToken(SECRET),
        secret: SECRET,
      }),
    ).toBe(false);
  });

  it('rejects a token that was not signed by the server', () => {
    const forged = `${'f'.repeat(43)}.${'0'.repeat(43)}`;

    expect(verifyCsrf({ cookie: forged, header: forged, secret: SECRET })).toBe(false);
  });

  it('rejects a token signed with another secret', () => {
    const token = issueCsrfToken('b'.repeat(32));

    expect(verifyCsrf({ cookie: token, header: token, secret: SECRET })).toBe(false);
  });

  it('rejects malformed tokens', () => {
    expect(verifyCsrf({ cookie: 'nodot', header: 'nodot', secret: SECRET })).toBe(false);
  });

  it('issues a different token every time', () => {
    expect(issueCsrfToken(SECRET)).not.toBe(issueCsrfToken(SECRET));
  });

  it('exports stable names', () => {
    expect(CSRF_COOKIE).toBe('tl_csrf');
    expect(CSRF_HEADER).toBe('x-csrf-token');
  });
});

describe('isCsrfExempt', () => {
  it('exempts safe methods', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      expect(isCsrfExempt(method, '/api/v1/me')).toBe(true);
    }
  });

  it('protects state changing methods', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(isCsrfExempt(method, '/api/auth/sign-in/email')).toBe(false);
      expect(isCsrfExempt(method, '/api/v1/me')).toBe(false);
    }
  });

  it('exempts signature verified webhooks only', () => {
    expect(isCsrfExempt('POST', '/api/v1/webhooks/stripe')).toBe(true);
    expect(isCsrfExempt('POST', '/api/v1/webhooksx')).toBe(false);
    expect(isCsrfExempt('POST', '/api/v1/me/webhooks/stripe')).toBe(false);
  });

  it('ignores the query string when matching paths', () => {
    expect(isCsrfExempt('POST', '/api/v1/webhooks/stripe?x=1')).toBe(true);
  });
});
