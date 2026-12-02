import { describe, expect, it } from 'vitest';
import type { SessionMembership } from '@/lib/auth/session-status';
import { pickCurrentMembership } from './current';

const first: SessionMembership = {
  workspaceId: 'w1',
  role: 'owner',
  workspace: { name: 'One', slug: 'one' },
};
const second: SessionMembership = {
  workspaceId: 'w2',
  role: 'member',
  workspace: { name: 'Two', slug: 'two' },
};

describe('pickCurrentMembership', () => {
  it('returns the membership named by the cookie', () => {
    expect(pickCurrentMembership([first, second], 'w2')).toBe(second);
  });

  it('falls back to the first membership when the cookie is missing or stale', () => {
    expect(pickCurrentMembership([first, second], undefined)).toBe(first);
    expect(pickCurrentMembership([first, second], 'gone')).toBe(first);
  });

  it('returns null without memberships', () => {
    expect(pickCurrentMembership([], 'w1')).toBeNull();
  });
});
