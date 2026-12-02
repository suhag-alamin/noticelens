import { describe, expect, it } from 'vitest';
import {
  auditQuerySchema,
  createWorkspaceSchema,
  inviteCreateSchema,
  memberRolePatchSchema,
  pageQuerySchema,
  uuidPageQuerySchema,
  updateWorkspaceSchema,
} from './workspace';

describe('workspace schemas', () => {
  it('accepts a valid create payload', () => {
    const result = createWorkspaceSchema.safeParse({
      name: 'Nordlicht',
      country: 'DE',
      teamSize: '5-15',
    });

    expect(result.success).toBe(true);
  });

  it('allows a partial update but rejects an empty one', () => {
    expect(updateWorkspaceSchema.safeParse({ name: 'New name' }).success).toBe(true);
    expect(updateWorkspaceSchema.safeParse({}).success).toBe(false);
  });

  it('never allows inviting as owner', () => {
    const result = inviteCreateSchema.safeParse({ email: 'a@example.com', role: 'owner' });

    expect(result.success).toBe(false);
  });

  it('lowercases and trims the invite email and defaults the role', () => {
    const result = inviteCreateSchema.parse({ email: '  Ana@Example.COM ' });

    expect(result).toEqual({ email: 'ana@example.com', role: 'member' });
  });

  it('accepts any role in a member role patch', () => {
    expect(memberRolePatchSchema.safeParse({ role: 'owner' }).success).toBe(true);
    expect(memberRolePatchSchema.safeParse({ role: 'root' }).success).toBe(false);
  });

  it('coerces and bounds the page limit', () => {
    expect(pageQuerySchema.parse({}).limit).toBe(20);
    expect(pageQuerySchema.parse({ limit: '50' }).limit).toBe(50);
    expect(pageQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('requires a uuid cursor where ids are uuids', () => {
    expect(uuidPageQuerySchema.safeParse({ cursor: 'abc' }).success).toBe(false);
    expect(
      uuidPageQuerySchema.safeParse({ cursor: '0198a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b' }).success,
    ).toBe(true);
    expect(auditQuerySchema.safeParse({ cursor: 'abc' }).success).toBe(false);
  });

  it('parses audit filters', () => {
    const result = auditQuerySchema.parse({
      action: 'member.removed',
      from: '2026-01-01T00:00:00.000Z',
    });

    expect(result.action).toBe('member.removed');
    expect(result.limit).toBe(20);
  });
});
