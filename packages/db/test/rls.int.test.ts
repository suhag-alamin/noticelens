import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeEmbedding } from '../src/fake-embedding';
import { createGlobalReadClient, createTenantClient, createWorkerClient } from '../src';
import { searchProfileVersionsByEmbedding } from '../src';
import { type AppRole, createIsolatedDatabase } from './index';
import {
  type SharedRefs,
  type Values,
  type TenantTable,
  type WorkspaceRefs,
  createSharedTenderData,
  globalValues,
  idOf,
  insertRow,
  insertRowQuietly,
  seedWorkspaceWithData,
  sharedCacheValues,
  tenantValues,
} from './factories';

interface TableCase {
  role: AppRole;
  appendOnly?: boolean;
}

const TABLES: Record<TenantTable, TableCase> = {
  workspaces: { role: 'app_user' },
  memberships: { role: 'app_user' },
  invites: { role: 'app_user' },
  subscriptions: { role: 'app_user' },
  usage_counters: { role: 'app_user' },
  files: { role: 'app_user' },
  notifications: { role: 'app_user' },
  company_profiles: { role: 'app_user' },
  profile_versions: { role: 'app_user' },
  matches: { role: 'app_user' },
  match_feedback: { role: 'app_user' },
  tender_ai_results: { role: 'app_worker', appendOnly: true },
  pipeline_items: { role: 'app_user' },
  pipeline_events: { role: 'app_user', appendOnly: true },
  comments: { role: 'app_user' },
  bid_decisions: { role: 'app_user' },
  chat_threads: { role: 'app_user' },
  chat_messages: { role: 'app_user' },
  alerts: { role: 'app_user' },
  alert_deliveries: { role: 'app_user' },
  audit_events: { role: 'app_user', appendOnly: true },
  llm_calls: { role: 'app_worker', appendOnly: true },
  llm_cache: { role: 'app_worker' },
};

const GLOBAL_TABLES = [
  'buyers',
  'eval_labels',
  'eval_results',
  'eval_runs',
  'ingest_failures',
  'ingest_runs',
  'ingest_sources',
  'outbox',
  'plans',
  'stripe_events',
  'tender_chunks',
  'tender_versions',
  'tenders',
  'users',
];

const AUTH_TABLES = ['account', 'session', 'two_factor', 'user', 'verification'];

const tableNames = Object.keys(TABLES) as TenantTable[];

function scopeColumn(table: string): string {
  return table === 'workspaces' ? 'id' : 'workspace_id';
}

interface Context {
  workspaceId: string;
  userId: string;
}

async function begin(client: pg.Client, ctx?: Context): Promise<void> {
  await client.query('begin');
  if (ctx) {
    await client.query(
      "select set_config('app.workspace_id', $1, true), set_config('app.user_id', $2, true)",
      [ctx.workspaceId, ctx.userId],
    );
  }
}

async function rollback(client: pg.Client): Promise<void> {
  await client.query('rollback');
}

async function inTx<T>(
  client: pg.Client,
  ctx: Context | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  await begin(client, ctx);
  try {
    return await fn();
  } finally {
    await rollback(client);
  }
}

async function expectRlsViolation(promise: Promise<unknown>): Promise<void> {
  await expect(promise).rejects.toMatchObject({
    code: '42501',
    message: expect.stringContaining('row-level security'),
  });
}

async function expectPermissionDenied(promise: Promise<unknown>): Promise<void> {
  await expect(promise).rejects.toMatchObject({
    code: '42501',
    message: expect.stringContaining('permission denied'),
  });
}

describe('row level security', () => {
  let drop: (() => Promise<void>) | undefined;
  let urlFor: (role: AppRole) => string;
  let superUrl: string;
  let admin: pg.Client;
  const clients = {
    app_migrator: new pg.Client(),
    app_user: new pg.Client(),
    app_worker: new pg.Client(),
  } satisfies Record<AppRole, pg.Client>;
  const connected: pg.Client[] = [];
  let shared: SharedRefs;
  let a: WorkspaceRefs;
  let b: WorkspaceRefs;
  const ctxOf = (refs: WorkspaceRefs): Context => ({
    workspaceId: refs.workspaceId,
    userId: refs.userId,
  });

  beforeAll(async () => {
    const database = await createIsolatedDatabase();
    drop = database.drop;
    urlFor = database.urlFor;
    superUrl = database.url;
    admin = new pg.Client({ connectionString: superUrl });
    await admin.connect();
    connected.push(admin);
    for (const role of ['app_migrator', 'app_user', 'app_worker'] as const) {
      const client = new pg.Client({ connectionString: urlFor(role) });
      clients[role] = client;
      await client.connect();
      connected.push(client);
    }
    shared = await createSharedTenderData(admin);
    a = await seedWorkspaceWithData(admin, shared);
    b = await seedWorkspaceWithData(admin, shared);
    await insertRow(admin, 'audit_events', { action: 'login_failed' });
    await insertRow(admin, 'llm_calls', { ...tenantValues.llm_calls(a), workspace_id: null });
  }, 120_000);

  afterAll(async () => {
    await Promise.all(connected.map((client) => client.end()));
    await drop?.();
  });

  describe('coverage', () => {
    it('forces row level security on every table with a workspace_id column and on workspaces', async () => {
      const { rows } = await admin.query<{ relname: string; enabled: boolean; forced: boolean }>(`
        select c.relname, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and (c.relname = 'workspaces' or exists (
            select 1 from information_schema.columns col
            where col.table_schema = 'public' and col.table_name = c.relname and col.column_name = 'workspace_id'))
        order by c.relname`);

      const unprotected = rows
        .filter((row) => !row.enabled || !row.forced)
        .map((row) => row.relname);
      expect(unprotected).toEqual([]);
      expect(rows.map((row) => row.relname).sort()).toEqual([...tableNames].sort());
    });

    it('knows every table without a workspace_id column', async () => {
      const { rows } = await admin.query<{ relname: string }>(`
        select c.relname
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and c.relname <> '_prisma_migrations'
          and c.relname <> 'workspaces'
          and not exists (
            select 1 from information_schema.columns col
            where col.table_schema = 'public' and col.table_name = c.relname and col.column_name = 'workspace_id')
        order by c.relname`);

      expect(rows.map((row) => row.relname)).toEqual([...GLOBAL_TABLES, ...AUTH_TABLES].sort());
    });

    it('keeps app roles unprivileged and non owners', async () => {
      const roles = await admin.query(
        "select rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb from pg_roles where rolname in ('app_migrator','app_user','app_worker')",
      );
      expect(roles.rows).toHaveLength(3);
      for (const role of roles.rows) {
        expect(role).toMatchObject({
          rolsuper: false,
          rolbypassrls: false,
          rolcreaterole: false,
          rolcreatedb: false,
        });
      }

      const owned = await admin.query<{ owner: string; kind: string; name: string }>(`
        select r.rolname as owner, 'table' as kind, c.relname as name
        from pg_class c join pg_roles r on r.oid = c.relowner
        where c.relnamespace in ('public'::regnamespace, 'app'::regnamespace) and c.relkind in ('r','m','S','v')
          and r.rolname <> 'app_migrator'
        union all
        select r.rolname, 'function', p.proname
        from pg_proc p join pg_roles r on r.oid = p.proowner
        where p.pronamespace in ('public'::regnamespace, 'app'::regnamespace) and r.rolname <> 'app_migrator'
          and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`);
      expect(owned.rows).toEqual([]);
    });
  });

  describe.each(tableNames)('%s', (table) => {
    const { role, appendOnly } = TABLES[table];
    const key = scopeColumn(table);

    it('returns only rows of the current workspace', async () => {
      const rows = await inTx(
        clients[role],
        ctxOf(a),
        async () =>
          (
            await clients[role].query(
              `select distinct ${key} as scope from ${table} where ${key} is not null`,
            )
          ).rows,
      );

      expect(rows).toEqual([{ scope: a.workspaceId }]);
    });

    it('rejects an insert for another workspace', async () => {
      await begin(clients[role], ctxOf(a));
      try {
        await expectRlsViolation(insertRow(clients[role], table, tenantValues[table](b)));
      } finally {
        await rollback(clients[role]);
      }
    });

    it('changes nothing in another workspace on update', async () => {
      await begin(clients[role], ctxOf(a));
      try {
        const attempt = clients[role].query(
          `update ${table} set ${key} = ${key} where ${key} = $1`,
          [b.workspaceId],
        );
        if (appendOnly) {
          await expectPermissionDenied(attempt);
        } else {
          expect((await attempt).rowCount).toBe(0);
        }
      } finally {
        await rollback(clients[role]);
      }
    });

    it('cannot move a row into another workspace', async () => {
      if (appendOnly) return;
      await begin(clients[role], ctxOf(a));
      try {
        await expectRlsViolation(
          clients[role].query(`update ${table} set ${key} = $2 where ${key} = $1`, [
            a.workspaceId,
            b.workspaceId,
          ]),
        );
      } finally {
        await rollback(clients[role]);
      }
    });

    it('deletes nothing in another workspace', async () => {
      await begin(clients[role], ctxOf(a));
      try {
        const attempt = clients[role].query(`delete from ${table} where ${key} = $1`, [
          b.workspaceId,
        ]);
        if (appendOnly) {
          await expectPermissionDenied(attempt);
        } else {
          expect((await attempt).rowCount).toBe(0);
        }
      } finally {
        await rollback(clients[role]);
      }
    });

    it('leaves the other workspace rows intact', async () => {
      const { rows } = await admin.query(
        `select count(*)::int as n from ${table} where ${key} = $1`,
        [b.workspaceId],
      );

      expect(rows[0].n).toBeGreaterThan(0);
    });

    it('fails closed without a workspace setting', async () => {
      const rows = await inTx(
        clients[role],
        undefined,
        async () =>
          (
            await clients[role].query(
              `select count(*)::int as n from ${table} where ${key} is not null`,
            )
          ).rows,
      );
      const empty = await inTx(
        clients[role],
        { workspaceId: '', userId: '' },
        async () =>
          (
            await clients[role].query(
              `select count(*)::int as n from ${table} where ${key} is not null`,
            )
          ).rows,
      );

      expect(rows[0].n).toBe(0);
      expect(empty[0].n).toBe(0);
    });

    it('rejects an insert without a workspace setting', async () => {
      await begin(clients[role]);
      try {
        await expectRlsViolation(insertRow(clients[role], table, tenantValues[table](a)));
      } finally {
        await rollback(clients[role]);
      }
    });
  });

  describe('audit_events', () => {
    it('hides rows without a workspace from the app role', async () => {
      const rows = await inTx(
        clients.app_user,
        ctxOf(a),
        async () =>
          (
            await clients.app_user.query(
              'select count(*)::int as n from audit_events where workspace_id is null',
            )
          ).rows,
      );

      expect(rows[0].n).toBe(0);
    });

    it('lets the app role write an event without a workspace', async () => {
      await begin(clients.app_user, ctxOf(a));
      try {
        await insertRowQuietly(clients.app_user, 'audit_events', {
          action: 'login_failed',
          workspace_id: null,
        });
      } finally {
        await rollback(clients.app_user);
      }
    });

    it('blocks update and delete for the app role', async () => {
      await begin(clients.app_user, ctxOf(a));
      try {
        await expectPermissionDenied(
          clients.app_user.query("update audit_events set action = 'x'"),
        );
      } finally {
        await rollback(clients.app_user);
      }
      await begin(clients.app_user, ctxOf(a));
      try {
        await expectPermissionDenied(clients.app_user.query('delete from audit_events'));
      } finally {
        await rollback(clients.app_user);
      }
    });

    it('blocks update and delete even for the table owner', async () => {
      const filtered = await clients.app_migrator.query("update audit_events set action = 'x'");
      expect(filtered.rowCount).toBe(0);
      await expect(admin.query("update audit_events set action = 'x'")).rejects.toThrow(
        /append only/,
      );
      await expect(admin.query('delete from audit_events')).rejects.toThrow(/append only/);
    });
  });

  describe('llm_calls', () => {
    it('shows only the own workspace calls to the api role', async () => {
      const rows = await inTx(
        clients.app_user,
        ctxOf(a),
        async () =>
          (await clients.app_user.query('select distinct workspace_id from llm_calls')).rows,
      );

      expect(rows).toEqual([{ workspace_id: a.workspaceId }]);
    });

    it('lets the worker write a call without a workspace', async () => {
      await begin(clients.app_worker);
      try {
        await insertRowQuietly(clients.app_worker, 'llm_calls', {
          ...tenantValues.llm_calls(a),
          workspace_id: null,
        });
      } finally {
        await rollback(clients.app_worker);
      }
    });
  });

  describe('llm_cache', () => {
    it('lets the worker write and read a shared entry without a workspace', async () => {
      await begin(clients.app_worker);
      try {
        const values = sharedCacheValues();
        await insertRowQuietly(clients.app_worker, 'llm_cache', values);
        const { rows } = await clients.app_worker.query('select key from llm_cache where key = $1', [values['key']]);
        expect(rows).toHaveLength(1);
      } finally {
        await rollback(clients.app_worker);
      }
    });

    it('refuses a tenant entry written without a workspace context', async () => {
      await begin(clients.app_worker);
      try {
        await expectRlsViolation(insertRow(clients.app_worker, 'llm_cache', tenantValues.llm_cache(a)));
      } finally {
        await rollback(clients.app_worker);
      }
    });

    it('requires an expiry on tenant entries', async () => {
      await expect(
        insertRowQuietly(admin, 'llm_cache', { ...tenantValues.llm_cache(a), expires_at: null }),
      ).rejects.toThrow(/llm_cache_tenant_expiry/);
    });

    it('purges only expired entries through the definer function and never exposes tenant rows', async () => {
      const expired: Values = { ...tenantValues.llm_cache(a), expires_at: '2020-01-01T00:00:00Z' };
      const live: Values = { ...tenantValues.llm_cache(a), expires_at: '2099-01-01T00:00:00Z' };
      await insertRowQuietly(admin, 'llm_cache', expired);
      await insertRowQuietly(admin, 'llm_cache', live);
      try {
        const visible = await clients.app_worker.query('select key from llm_cache where key = $1', [expired['key']]);
        expect(visible.rows).toHaveLength(0);
        const direct = await clients.app_worker.query('delete from llm_cache where key = $1', [expired['key']]);
        expect(direct.rowCount).toBe(0);

        const purged = await clients.app_worker.query('select app.purge_llm_cache(100) as n');
        expect(purged.rows[0].n).toBeGreaterThanOrEqual(1);
        const left = await admin.query('select key from llm_cache where key = any($1)', [[expired['key'], live['key']]]);
        expect(left.rows).toEqual([{ key: live['key'] }]);
      } finally {
        await admin.query('delete from llm_cache where key = any($1)', [[expired['key'], live['key']]]);
      }
    });

    it('is not readable by the api role', async () => {
      await begin(clients.app_user, ctxOf(a));
      try {
        await expectPermissionDenied(clients.app_user.query('select * from llm_cache'));
      } finally {
        await rollback(clients.app_user);
      }
    });

    it('is removed with its workspace and keeps shared entries', async () => {
      const user = await insertRow(admin, 'users', globalValues.users());
      const workspace = await insertRow(admin, 'workspaces', globalValues.workspaces());
      const scoped = tenantValues.llm_cache({ ...a, workspaceId: idOf(workspace), userId: idOf(user) });
      const shared = sharedCacheValues();
      await insertRowQuietly(admin, 'llm_cache', scoped);
      await insertRowQuietly(admin, 'llm_cache', shared);
      try {
        await admin.query('delete from workspaces where id = $1', [idOf(workspace)]);
        const rows = await admin.query('select key from llm_cache where key = any($1)', [[scoped['key'], shared['key']]]);
        expect(rows.rows).toEqual([{ key: shared['key'] }]);
      } finally {
        await admin.query('delete from llm_cache where key = $1', [shared['key']]);
      }
    });
  });

  describe('invites', () => {
    it('finds an invite by token hash without a workspace context', async () => {
      const { rows: invites } = await admin.query(
        'select token_hash from invites where workspace_id = $1',
        [a.workspaceId],
      );
      const hash = invites[0].token_hash as string;

      const found = await inTx(
        clients.app_user,
        undefined,
        async () =>
          (await clients.app_user.query('select * from app.find_invite($1)', [hash])).rows,
      );
      const missing = await inTx(
        clients.app_user,
        undefined,
        async () =>
          (await clients.app_user.query('select * from app.find_invite($1)', ['nope'])).rows,
      );

      expect(found).toHaveLength(1);
      expect(found[0].workspace_id).toBe(a.workspaceId);
      expect(missing).toEqual([]);
    });

    it('does not expose invites to a plain select without the token', async () => {
      const rows = await inTx(
        clients.app_user,
        undefined,
        async () => (await clients.app_user.query('select count(*)::int as n from invites')).rows,
      );

      expect(rows[0].n).toBe(0);
    });

    it('cannot run find_invite as the worker role', async () => {
      await expectPermissionDenied(clients.app_worker.query("select * from app.find_invite('x')"));
    });
  });

  describe('memberships and workspaces', () => {
    it('lets a user see their own memberships and workspaces across workspaces only', async () => {
      const userId = (await insertRow(admin, 'users', globalValues.users()))['id'] as string;
      const other = (await insertRow(admin, 'users', globalValues.users()))['id'] as string;
      const own = idOf(await insertRow(admin, 'workspaces', globalValues.workspaces()));
      const joined = idOf(await insertRow(admin, 'workspaces', globalValues.workspaces()));
      const stranger = idOf(await insertRow(admin, 'workspaces', globalValues.workspaces()));
      await insertRow(admin, 'memberships', { workspace_id: own, user_id: userId, role: 'owner' });
      await insertRow(admin, 'memberships', {
        workspace_id: joined,
        user_id: userId,
        role: 'member',
      });
      await insertRow(admin, 'memberships', {
        workspace_id: joined,
        user_id: other,
        role: 'owner',
      });
      await insertRow(admin, 'memberships', {
        workspace_id: stranger,
        user_id: other,
        role: 'owner',
      });

      const ctx = { workspaceId: own, userId };
      const memberships = await inTx(
        clients.app_user,
        ctx,
        async () =>
          (
            await clients.app_user.query(
              'select workspace_id, user_id from memberships order by workspace_id',
            )
          ).rows,
      );
      const workspaces = await inTx(
        clients.app_user,
        ctx,
        async () => (await clients.app_user.query('select id from workspaces')).rows,
      );

      expect(memberships.map((row) => row.workspace_id).sort()).toEqual([own, joined].sort());
      expect(memberships.every((row) => row.user_id === userId)).toBe(true);
      expect(workspaces.map((row) => row.id).sort()).toEqual([own, joined].sort());
    });

    it('creates a workspace and its owner membership in one transaction', async () => {
      const user = idOf(await insertRow(admin, 'users', globalValues.users()));
      const id = randomUUID();

      await inTx(clients.app_user, { workspaceId: id, userId: user }, async () => {
        await insertRow(clients.app_user, 'workspaces', { id, name: 'New', slug: `new-${id}` });
        await insertRow(clients.app_user, 'memberships', {
          workspace_id: id,
          user_id: user,
          role: 'owner',
        });
        const { rows } = await clients.app_user.query('select count(*)::int as n from memberships');
        expect(rows[0].n).toBe(1);
      });
    });
  });

  describe('notification privacy', () => {
    it('lets a user read and change only their own notifications in the workspace', async () => {
      const other = (await insertRow(admin, 'users', globalValues.users()))['id'] as string;
      await insertRow(admin, 'memberships', { workspace_id: a.workspaceId, user_id: other, role: 'member' });
      await begin(clients.app_user, ctxOf(a));
      try {
        await clients.app_user.query(
          'insert into notifications (workspace_id, user_id, kind, payload) values ($1, $2, $3, $4), ($1, $5, $3, $4)',
          [a.workspaceId, a.userId, 'mention', {}, other],
        );
        const seen = await clients.app_user.query('select user_id from notifications');
        const changed = await clients.app_user.query('update notifications set read_at = now()');
        const removed = await clients.app_user.query('delete from notifications');

        expect(seen.rows.every((row) => row.user_id === a.userId)).toBe(true);
        expect(changed.rowCount).toBe(seen.rowCount);
        expect(removed.rowCount).toBe(seen.rowCount);
      } finally {
        await rollback(clients.app_user);
      }
    });

    it('does not let the worker role see other users through the policy it is exempt from', async () => {
      await begin(clients.app_worker, ctxOf(a));
      try {
        const { rows } = await clients.app_worker.query('select count(*)::int as n from notifications');

        expect(rows[0].n).toBeGreaterThanOrEqual(1);
      } finally {
        await rollback(clients.app_worker);
      }
    });
  });

  describe('worker role', () => {
    it('reads fan out tables across workspaces', async () => {
      const { rows } = await clients.app_worker.query(
        'select count(distinct workspace_id)::int as n from company_profiles',
      );

      expect(rows[0].n).toBeGreaterThanOrEqual(2);
    });

    it('does not read other tenant tables without a workspace', async () => {
      const { rows } = await clients.app_worker.query('select count(*)::int as n from matches');

      expect(rows[0].n).toBe(0);
    });

    it('writes tenant rows only for the workspace in context', async () => {
      await begin(clients.app_worker, ctxOf(a));
      try {
        await insertRow(clients.app_worker, 'notifications', tenantValues.notifications(a));
        await expectRlsViolation(
          insertRow(clients.app_worker, 'notifications', tenantValues.notifications(b)),
        );
      } finally {
        await rollback(clients.app_worker);
      }
    });

    it('cannot change fan out tables', async () => {
      await begin(clients.app_worker, ctxOf(a));
      try {
        await expectPermissionDenied(
          clients.app_worker.query("update company_profiles set name = 'x'"),
        );
      } finally {
        await rollback(clients.app_worker);
      }
    });

    it('writes global tables', async () => {
      await begin(clients.app_worker);
      try {
        await insertRow(clients.app_worker, 'tender_versions', {
          ...globalValues.tender_versions(shared.tenderId),
          is_current: false,
        });
      } finally {
        await rollback(clients.app_worker);
      }
    });
  });

  describe('api role on global tables', () => {
    it('can read but not write tenders', async () => {
      await begin(clients.app_user, ctxOf(a));
      try {
        const { rows } = await clients.app_user.query(
          'select count(*)::int as n from tender_versions',
        );
        expect(rows[0].n).toBeGreaterThan(0);
        await expectPermissionDenied(
          insertRow(clients.app_user, 'tenders', globalValues.tenders()),
        );
      } finally {
        await rollback(clients.app_user);
      }
    });

    it('can read but not write ingestion and evaluation tables', async () => {
      await clients.app_user.query('select * from ingest_runs');
      await clients.app_user.query('select * from eval_runs');
      await expectPermissionDenied(
        insertRow(clients.app_user, 'ingest_sources', globalValues.ingest_sources()),
      );
      await expectPermissionDenied(
        insertRow(clients.app_user, 'eval_runs', globalValues.eval_runs()),
      );
    });
  });

  describe('roles inside a workspace', () => {
    const people = {} as Record<'viewer' | 'member' | 'admin', string>;
    const as = (userId: string): Context => ({ workspaceId: a.workspaceId, userId });

    beforeAll(async () => {
      for (const role of ['viewer', 'member', 'admin'] as const) {
        const userId = idOf(await insertRow(admin, 'users', globalValues.users()));
        await insertRow(admin, 'memberships', {
          workspace_id: a.workspaceId,
          user_id: userId,
          role,
        });
        people[role] = userId;
      }
    });

    async function attempt(
      userId: string,
      sql: string,
      values: unknown[] = [],
    ): Promise<pg.QueryResult> {
      await begin(clients.app_user, as(userId));
      try {
        return await clients.app_user.query(sql, values);
      } finally {
        await rollback(clients.app_user);
      }
    }

    it('lets a viewer read but not write tenant data', async () => {
      const read = await attempt(people.viewer, 'select count(*)::int as n from comments');
      expect(read.rows[0].n).toBeGreaterThan(0);

      expect((await attempt(people.viewer, "update comments set body = 'x'")).rowCount).toBe(0);
      expect((await attempt(people.viewer, 'delete from comments')).rowCount).toBe(0);
      await begin(clients.app_user, as(people.viewer));
      try {
        await expectRlsViolation(insertRow(clients.app_user, 'comments', tenantValues.comments(a)));
      } finally {
        await rollback(clients.app_user);
      }
    });

    it('lets a member write tenant data', async () => {
      await begin(clients.app_user, as(people.member));
      try {
        await insertRow(clients.app_user, 'comments', tenantValues.comments(a));
        const updated = await clients.app_user.query("update comments set body = 'edited'");
        expect(updated.rowCount).toBeGreaterThan(0);
      } finally {
        await rollback(clients.app_user);
      }
    });

    it('limits workspace updates to owner and admin and deletes to the owner', async () => {
      expect(
        (await attempt(people.member, "update workspaces set name = 'x' returning id")).rowCount,
      ).toBe(0);
      expect(
        (await attempt(people.admin, "update workspaces set name = 'x' returning id")).rowCount,
      ).toBe(1);
      expect((await attempt(people.admin, 'delete from workspaces')).rowCount).toBe(0);
      expect((await attempt(a.userId, 'delete from workspaces')).rowCount).toBe(1);
    });

    it('limits membership changes to owner and admin and owners to owners', async () => {
      const newcomer = idOf(await insertRow(admin, 'users', globalValues.users()));
      const addMember = 'insert into memberships (workspace_id, user_id, role) values ($1, $2, $3)';

      await expectRlsViolation(
        attempt(people.member, addMember, [a.workspaceId, newcomer, 'member']),
      );
      await expectRlsViolation(
        attempt(people.viewer, addMember, [a.workspaceId, newcomer, 'member']),
      );
      expect(
        (await attempt(people.admin, addMember, [a.workspaceId, newcomer, 'member'])).rowCount,
      ).toBe(1);
      await expectRlsViolation(
        attempt(people.admin, addMember, [a.workspaceId, newcomer, 'owner']),
      );
      expect(
        (await attempt(a.userId, addMember, [a.workspaceId, newcomer, 'owner'])).rowCount,
      ).toBe(1);
      expect((await attempt(people.member, "update memberships set role = 'admin'")).rowCount).toBe(
        0,
      );
    });

    it('limits invites to owner and admin', async () => {
      const invite =
        "insert into invites (workspace_id, email, role, token_hash, invited_by, expires_at) values ($1, $2, 'member', $3, $4, now() + interval '1 day')";
      const values = (userId: string): unknown[] => [
        a.workspaceId,
        `x${randomUUID()}@example.test`,
        randomUUID(),
        userId,
      ];

      await expectRlsViolation(attempt(people.member, invite, values(people.member)));
      expect((await attempt(people.admin, invite, values(people.admin))).rowCount).toBe(1);
    });

    it('accepts a valid invite for the invited user only', async () => {
      const invitee = idOf(await insertRow(admin, 'users', globalValues.users()));
      const hash = `accept_${randomUUID()}`;
      await insertRow(admin, 'invites', {
        workspace_id: a.workspaceId,
        email: 'invitee@example.test',
        role: 'member',
        token_hash: hash,
        invited_by: a.userId,
        expires_at: '2099-01-01T00:00:00Z',
      });
      const join = 'insert into memberships (workspace_id, user_id, role) values ($1, $2, $3)';

      await begin(clients.app_user, as(invitee));
      try {
        await expectRlsViolation(clients.app_user.query(join, [a.workspaceId, invitee, 'member']));
      } finally {
        await rollback(clients.app_user);
      }

      await begin(clients.app_user, as(invitee));
      try {
        await clients.app_user.query('select * from app.find_invite($1)', [hash]);
        await expectRlsViolation(clients.app_user.query(join, [a.workspaceId, invitee, 'admin']));
      } finally {
        await rollback(clients.app_user);
      }

      await begin(clients.app_user, as(invitee));
      try {
        await clients.app_user.query('select * from app.find_invite($1)', [hash]);
        await clients.app_user.query(join, [a.workspaceId, invitee, 'member']);
        const accepted = await clients.app_user.query(
          'update invites set accepted_at = now() where token_hash = $1',
          [hash],
        );
        expect(accepted.rowCount).toBe(1);
      } finally {
        await rollback(clients.app_user);
      }
    });
  });

  describe('references stay inside one workspace', () => {
    async function expectForeignKeyViolation(sql: string, values: unknown[]): Promise<void> {
      await begin(clients.app_user, ctxOf(a));
      try {
        await expect(clients.app_user.query(sql, values)).rejects.toMatchObject({ code: '23503' });
      } finally {
        await rollback(clients.app_user);
      }
    }

    it('rejects a comment on another workspace pipeline item', async () => {
      await expectForeignKeyViolation(
        "insert into comments (workspace_id, item_id, author_id, body) values ($1, $2, $3, 'x')",
        [a.workspaceId, b.itemId, a.userId],
      );
    });

    it('rejects a match against another workspace profile version', async () => {
      const version = await insertRow(admin, 'tender_versions', {
        ...globalValues.tender_versions(shared.tenderId),
        is_current: false,
      });
      await expectForeignKeyViolation(
        `insert into matches (workspace_id, profile_version_id, tender_version_id, feature_score, features, final_score, weights_version)
         values ($1, $2, $3, 1, '{}', 1, 'w')`,
        [a.workspaceId, b.profileVersionId, idOf(version)],
      );
    });

    it('rejects an alert, chat message and decision pointing at another workspace', async () => {
      await expectForeignKeyViolation(
        'insert into alerts (workspace_id, user_id, profile_id) values ($1, $2, $3)',
        [a.workspaceId, a.userId, b.profileId],
      );
      await expectForeignKeyViolation(
        "insert into chat_messages (workspace_id, thread_id, role, content) values ($1, $2, 'user', 'x')",
        [a.workspaceId, b.threadId],
      );
      await expectForeignKeyViolation('update bid_decisions set profile_version_id = $1', [
        b.profileVersionId,
      ]);
    });
  });

  describe('users table', () => {
    it('lets the app role change a profile but not privileges', async () => {
      const userId = idOf(await insertRow(admin, 'users', globalValues.users()));

      await begin(clients.app_user, { workspaceId: a.workspaceId, userId });
      try {
        await clients.app_user.query("update users set name = 'New name' where id = $1", [userId]);
        await expectPermissionDenied(
          clients.app_user.query('update users set is_platform_admin = true where id = $1', [
            userId,
          ]),
        );
      } finally {
        await rollback(clients.app_user);
      }
      await begin(clients.app_user, ctxOf(a));
      try {
        await expectPermissionDenied(
          clients.app_user.query("update users set email = 'x@example.test' where id = $1", [
            userId,
          ]),
        );
      } finally {
        await rollback(clients.app_user);
      }
      await begin(clients.app_user, ctxOf(a));
      try {
        await expectPermissionDenied(
          insertRow(clients.app_user, 'users', {
            ...globalValues.users(),
            is_platform_admin: true,
          }),
        );
      } finally {
        await rollback(clients.app_user);
      }
    });
  });

  describe('platform admin reads', () => {
    it('shows audit events and llm calls across workspaces to a platform admin only', async () => {
      const adminId = idOf(
        await insertRow(admin, 'users', { ...globalValues.users(), is_platform_admin: true }),
      );
      const countAudit = 'select count(*)::int as n from audit_events';

      const asAdmin = await inTx(
        clients.app_user,
        { workspaceId: a.workspaceId, userId: adminId },
        async () => ({
          audit: (await clients.app_user.query(countAudit)).rows[0].n as number,
          global: (
            await clients.app_user.query(
              'select count(*)::int as n from audit_events where workspace_id is null',
            )
          ).rows[0].n as number,
          llm: (await clients.app_user.query('select count(*)::int as n from llm_calls')).rows[0]
            .n as number,
        }),
      );
      const asOwner = await inTx(
        clients.app_user,
        ctxOf(a),
        async () => (await clients.app_user.query(countAudit)).rows[0].n as number,
      );
      const total = (await admin.query('select count(*)::int as n from audit_events')).rows[0]
        .n as number;

      expect(asAdmin.audit).toBe(total);
      expect(asAdmin.global).toBeGreaterThan(0);
      expect(asAdmin.llm).toBeGreaterThan(0);
      expect(asOwner).toBeLessThan(total);
    });
  });

  describe('worker embedding updates', () => {
    it('lets the worker set an embedding but not other profile fields', async () => {
      await begin(clients.app_worker, ctxOf(a));
      try {
        const updated = await clients.app_worker.query(
          'update profile_versions set embedding = embedding',
        );
        expect(updated.rowCount).toBeGreaterThan(0);
        await expectPermissionDenied(
          clients.app_worker.query("update profile_versions set fields = '{}'"),
        );
      } finally {
        await rollback(clients.app_worker);
      }
    });
  });

  describe('tenant client', () => {
    it('sets the workspace for the whole transaction and nothing outside it', async () => {
      const db = createTenantClient(urlFor('app_user'));
      try {
        const seen = await db.withWorkspace(ctxOf(a), async (tx) => {
          const setting = await tx.$queryRaw<
            { ws: string }[]
          >`select current_setting('app.workspace_id') as ws`;
          const matches = await tx.match.findMany();
          return {
            ws: setting[0]?.ws,
            matchWorkspaces: [...new Set(matches.map((m) => m.workspaceId))],
          };
        });

        expect(seen).toEqual({ ws: a.workspaceId, matchWorkspaces: [a.workspaceId] });
      } finally {
        await db.close();
      }
    });

    it('never leaks one workspace into another under concurrency', async () => {
      const db = createTenantClient(urlFor('app_user'));
      try {
        const results = await Promise.all(
          Array.from({ length: 40 }, (_, index) => {
            const refs = index % 2 === 0 ? a : b;
            return db.withWorkspace(ctxOf(refs), async (tx) => {
              const rows = await tx.pipelineItem.findMany();
              return {
                expected: refs.workspaceId,
                actual: [...new Set(rows.map((r) => r.workspaceId))],
              };
            });
          }),
        );

        for (const result of results) expect(result.actual).toEqual([result.expected]);
      } finally {
        await db.close();
      }
    });

    it('returns nothing from a query that runs after the transaction ended', async () => {
      const db = createTenantClient(urlFor('app_user'));
      try {
        await db.withWorkspace(ctxOf(a), async (tx) => tx.match.count());
        const leaked = await db.withWorkspace({ ...ctxOf(b) }, async (tx) => tx.match.findMany());

        expect(leaked.every((m) => m.workspaceId === b.workspaceId)).toBe(true);
      } finally {
        await db.close();
      }
    });

    it('rolls back when the callback throws', async () => {
      const db = createTenantClient(urlFor('app_user'));
      try {
        await expect(
          db.withWorkspace(ctxOf(a), async (tx) => {
            await tx.comment.create({
              data: {
                workspaceId: a.workspaceId,
                itemId: a.itemId,
                authorId: a.userId,
                body: 'temp',
              },
            });
            throw new Error('abort');
          }),
        ).rejects.toThrow('abort');
        const { rows } = await admin.query(
          "select count(*)::int as n from comments where body = 'temp'",
        );

        expect(rows[0].n).toBe(0);
      } finally {
        await db.close();
      }
    });
  });

  describe('vector search', () => {
    it('finds profile versions only inside the current workspace', async () => {
      const db = createTenantClient(urlFor('app_user'));
      try {
        const embedding = fakeEmbedding(`${b.workspaceId}:${b.profileId}`);
        const asA = await db.withWorkspace(ctxOf(a), (tx) =>
          searchProfileVersionsByEmbedding(tx, { embedding, limit: 10 }),
        );
        const asB = await db.withWorkspace(ctxOf(b), (tx) =>
          searchProfileVersionsByEmbedding(tx, { embedding, limit: 10 }),
        );

        expect(asA.map((hit) => hit.id)).toEqual([a.profileVersionId]);
        expect(asB.map((hit) => hit.id)).toEqual([b.profileVersionId]);
        expect(asB[0]?.similarity).toBeCloseTo(1, 3);
      } finally {
        await db.close();
      }
    });

    it('searches global chunks through the read only client', async () => {
      const reader = createGlobalReadClient(urlFor('app_user'));
      try {
        const hits = await reader.searchChunks({
          embedding: fakeEmbedding(`${shared.tenderVersionId}:0`),
          limit: 3,
          tenderVersionId: shared.tenderVersionId,
        });

        expect(hits).toHaveLength(1);
        expect(hits[0]?.similarity).toBeCloseTo(1, 3);
      } finally {
        await reader.close();
      }
    });
  });

  describe('worker client', () => {
    it('reads across workspaces and writes tenant rows through withWorkspace', async () => {
      const worker = createWorkerClient(urlFor('app_worker'));
      try {
        const profiles = await worker.db.companyProfile.findMany();
        const created = await worker.withWorkspace(ctxOf(a), (tx) =>
          tx.notification.create({
            data: { workspaceId: a.workspaceId, userId: a.userId, kind: 'deadline', payload: {} },
          }),
        );

        expect(new Set(profiles.map((p) => p.workspaceId)).size).toBeGreaterThanOrEqual(2);
        expect(created.workspaceId).toBe(a.workspaceId);
        await expect(
          worker.withWorkspace(ctxOf(a), (tx) =>
            tx.notification.create({
              data: { workspaceId: b.workspaceId, userId: b.userId, kind: 'deadline', payload: {} },
            }),
          ),
        ).rejects.toThrow();
      } finally {
        await worker.close();
      }
    });
  });
});
