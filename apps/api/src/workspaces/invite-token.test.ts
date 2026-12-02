import { describe, expect, it } from 'vitest';
import { generateInviteToken, hashInviteToken } from './invite-token';

describe('invite tokens', () => {
  it('generates url-safe, unique tokens', () => {
    const first = generateInviteToken();
    const second = generateInviteToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it('hashes deterministically to sha256 hex without storing the token', () => {
    const token = generateInviteToken();

    expect(hashInviteToken(token)).toBe(hashInviteToken(token));
    expect(hashInviteToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken(token)).not.toContain(token);
  });
});
