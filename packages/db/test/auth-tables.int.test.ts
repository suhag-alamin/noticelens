import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthClient } from '../src';
import { type IsolatedDatabase, createIsolatedDatabase } from './index';

describe('auth tables', () => {
  let db: IsolatedDatabase;

  beforeAll(async () => {
    db = await createIsolatedDatabase();
  });

  afterAll(async () => {
    await db.drop();
  });

  async function asRole<T>(
    role: 'app_user' | 'app_worker',
    fn: (c: pg.Client) => Promise<T>,
  ): Promise<T> {
    const client = new pg.Client({ connectionString: db.urlFor(role) });
    await client.connect();
    try {
      return await fn(client);
    } finally {
      await client.end();
    }
  }

  it('lets the api role write and read auth users', async () => {
    const auth = createAuthClient(db.urlFor('app_user'));
    const id = randomUUID();

    await auth.authUser.create({ data: { id, name: 'Ada', email: 'Ada@Example.com' } });
    const found = await auth.authUser.findUnique({ where: { email: 'ada@example.com' } });
    await auth.$disconnect();

    expect(found?.id).toBe(id);
  });

  it('keeps auth tables unreachable for the worker role', async () => {
    const result = asRole('app_worker', (c) => c.query('select 1 from "user"'));

    await expect(result).rejects.toThrow(/permission denied/);
  });

  it('cascades sessions when the auth user is deleted', async () => {
    const auth = createAuthClient(db.urlFor('app_user'));
    const id = randomUUID();
    await auth.authUser.create({ data: { id, name: 'Bo', email: 'bo@example.com' } });
    await auth.authSession.create({
      data: {
        id: randomUUID(),
        userId: id,
        token: randomUUID(),
        expiresAt: new Date(Date.now() + 1000),
      },
    });

    await auth.authUser.delete({ where: { id } });
    const left = await auth.authSession.count({ where: { userId: id } });
    await auth.$disconnect();

    expect(left).toBe(0);
  });

  it('stores two factor verification time on the session', async () => {
    const auth = createAuthClient(db.urlFor('app_user'));
    const id = randomUUID();
    await auth.authUser.create({ data: { id, name: 'Cy', email: 'cy@example.com' } });
    const session = await auth.authSession.create({
      data: {
        id: randomUUID(),
        userId: id,
        token: randomUUID(),
        expiresAt: new Date(Date.now() + 1000),
      },
    });

    expect(session.twoFactorVerifiedAt).toBeNull();
    const updated = await auth.authSession.update({
      where: { id: session.id },
      data: { twoFactorVerifiedAt: new Date() },
    });
    await auth.$disconnect();

    expect(updated.twoFactorVerifiedAt).toBeInstanceOf(Date);
  });
});
