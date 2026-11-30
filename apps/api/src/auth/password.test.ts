import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('hashes with argon2id and the OWASP minimum parameters', async () => {
    const hash = await hashPassword('a long unlikely passphrase');

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('a long unlikely passphrase');

    expect(await verifyPassword({ hash, password: 'a long unlikely passphrase' })).toBe(true);
    expect(await verifyPassword({ hash, password: 'a long unlikely passphrasf' })).toBe(false);
  });

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same-password-1'),
      hashPassword('same-password-1'),
    ]);

    expect(a).not.toBe(b);
  });

  it('returns false for a malformed hash instead of throwing', async () => {
    expect(await verifyPassword({ hash: 'not-a-hash', password: 'whatever-password' })).toBe(false);
  });
});
