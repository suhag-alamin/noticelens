import { describe, expect, it } from 'vitest';
import { DEFAULT_RETURN_TO, buildLoginUrl, safeReturnTo } from './return-to';

describe('safeReturnTo', () => {
  it.each([
    '/app',
    '/app/tenders?x=1',
    '/admin/users',
    '/app/settings/security#top',
    '/invite/abc-DEF_123',
  ])(
    'keeps %s',
    (value) => {
      expect(safeReturnTo(value)).toBe(value);
    },
  );

  it.each([
    'https://evil.example.com/app',
    '//evil.example.com',
    '/\\evil.example.com',
    '/app/../../etc',
    'javascript:alert(1)',
    '/login',
    '/api/auth/sign-out',
    '',
    'app',
    '/appx',
    '/invitex',
    '/invite/../app',
    '/app\n/x',
    '/app%0d%0aSet-Cookie:x=1',
  ])('rejects %j', (value) => {
    expect(safeReturnTo(value)).toBe(DEFAULT_RETURN_TO);
  });

  it('falls back for missing and non string values', () => {
    expect(safeReturnTo(undefined)).toBe(DEFAULT_RETURN_TO);
    expect(safeReturnTo(null)).toBe(DEFAULT_RETURN_TO);
    expect(safeReturnTo(['/app'] as unknown as string)).toBe(DEFAULT_RETURN_TO);
  });
});

describe('buildLoginUrl', () => {
  it('encodes the return target', () => {
    expect(buildLoginUrl('/app/tenders?q=a b')).toBe(
      '/login?returnTo=%2Fapp%2Ftenders%3Fq%3Da%20b',
    );
  });

  it('drops an unsafe target', () => {
    expect(buildLoginUrl('https://evil.example.com')).toBe('/login');
  });
});
