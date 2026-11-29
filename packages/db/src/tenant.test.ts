import { describe, expect, it } from 'vitest';
import { createTenantClient } from './tenant';

const UNREACHABLE = 'postgresql://app_user:x@127.0.0.1:1/none';

describe('withWorkspace', () => {
  it('rejects a workspace id that is not a uuid before touching the database', async () => {
    const db = createTenantClient(UNREACHABLE);

    await expect(
      db.withWorkspace({ workspaceId: "x'; drop table workspaces; --", userId: 'u1' }, async () => 1),
    ).rejects.toThrow();
    await db.close();
  });

  it('rejects an empty user id', async () => {
    const db = createTenantClient(UNREACHABLE);

    await expect(
      db.withWorkspace({ workspaceId: '0195f3f0-0000-7000-8000-000000000001', userId: '' }, async () => 1),
    ).rejects.toThrow();
    await db.close();
  });
});
