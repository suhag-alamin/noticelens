import { describe, expect, it } from 'vitest';
import { isBreachedPassword } from './breached-passwords';

describe('isBreachedPassword', () => {
  it('flags common passwords regardless of case', () => {
    expect(isBreachedPassword('password')).toBe(true);
    expect(isBreachedPassword('PassWord')).toBe(true);
    expect(isBreachedPassword('123456')).toBe(true);
  });

  it('accepts an unlisted passphrase', () => {
    expect(isBreachedPassword('correct horse battery staple 91')).toBe(false);
  });

  it('does not match substrings of listed passwords', () => {
    expect(isBreachedPassword('my-password-is-long-enough')).toBe(false);
  });
});
