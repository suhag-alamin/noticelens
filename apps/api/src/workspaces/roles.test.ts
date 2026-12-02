import { describe, expect, it } from 'vitest';
import { hasMinRole } from './roles';

describe('hasMinRole', () => {
  it.each([
    ['owner', 'owner', true],
    ['owner', 'viewer', true],
    ['admin', 'owner', false],
    ['admin', 'admin', true],
    ['member', 'admin', false],
    ['member', 'viewer', true],
    ['viewer', 'member', false],
    ['viewer', 'viewer', true],
  ] as const)('%s against minimum %s is %s', (actual, minimum, expected) => {
    expect(hasMinRole(actual, minimum)).toBe(expected);
  });
});
