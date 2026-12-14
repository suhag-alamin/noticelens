import { randomUUID } from 'node:crypto';
import { createWorkerClient, type WorkerClient } from '@noticelens/db';
import { createIsolatedDatabase, getTestInfra, uniqueRedisPrefix } from '@noticelens/db/test';
import { entitlementCacheKey, stripeEventJobKey } from '@noticelens/shared';
import { Redis } from 'ioredis';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env';
import { BillingProcessEventHandler } from '../src/jobs/billing.handler';
import type { JobRuntime } from '../src/jobs/job-runtime';
import type {
  SubscriptionSnapshot,
  SubscriptionSource,
} from '../src/jobs/stripe-subscription-source';
import { MetricsService } from '../src/metrics/metrics.service';

const quiet = (): unknown => ({
  info: () => undefined,
  error: () => undefined,
  warn: () => undefined,
  child: quiet,
});

const customers = new Map<string, string>();
const PRO_PRICE = 'price_pro_test';
const PERIOD_END = new Date('2027-01-15T00:00:00Z');

function snapshot(overrides: Partial<SubscriptionSnapshot> = {}): SubscriptionSnapshot {
  return {
    id: 'sub_1',
    customerId: overrides.workspaceId
      ? (customers.get(overrides.workspaceId) ?? null)
      : `cus_${randomUUID()}`,
    status: 'active',
    priceId: PRO_PRICE,
    currentPeriodEnd: PERIOD_END,
    cancelAtPeriodEnd: false,
    workspaceId: null,
    ...overrides,
  };
}

describe('billing.process-event handler', () => {
  let admin: pg.Client;
  let dropDatabase: () => Promise<void>;
  let workerDb: WorkerClient;
  let redis: Redis;
  let prefix: string;
  let current: SubscriptionSnapshot;
  const retrieve = vi.fn(async () => current);
  let handler: BillingProcessEventHandler;

  beforeAll(async () => {
    const infra = getTestInfra();
    const database = await createIsolatedDatabase(infra);
    dropDatabase = database.drop;
    admin = new pg.Client({ connectionString: database.url });
    await admin.connect();
    await admin.query(
      `insert into plans (code, name, price_cents, limits, stripe_price_id) values
       ('free', 'Free', 0, '{}', null), ('pro', 'Pro', 2900, '{}', $1)
       on conflict (code) do update set stripe_price_id = excluded.stripe_price_id`,
      [PRO_PRICE],
    );
    workerDb = createWorkerClient(database.urlFor('app_worker'));
    redis = new Redis(infra.redisUrl, { maxRetriesPerRequest: null });
    prefix = uniqueRedisPrefix();
    const env = loadEnv({ REDIS_URL: infra.redisUrl, QUEUE_PREFIX: prefix });
    const runtime = { logger: quiet(), metrics: new MetricsService() } as unknown as JobRuntime;
    const source: SubscriptionSource = { retrieve };
    handler = new BillingProcessEventHandler(
      runtime,
      workerDb,
      source,
      redis,
      env,
      quiet() as never,
    );
  });

  afterAll(async () => {
    await workerDb.close();
    redis.disconnect();
    await admin.end();
    await dropDatabase();
  });

  async function seedWorkspace(customerId: string = `cus_${randomUUID()}`): Promise<string> {
    const id = randomUUID();
    customers.set(id, customerId);
    await admin.query('insert into workspaces (id, name, slug) values ($1, $2, $3)', [
      id,
      'Billing test',
      `bt-${id}`,
    ]);
    await admin.query(
      "insert into subscriptions (workspace_id, plan_code, stripe_customer_id) values ($1, 'free', $2)",
      [id, customerId],
    );
    return id;
  }

  async function storeEvent(type: string, object: Record<string, unknown>): Promise<string> {
    const eventId = `evt_${randomUUID()}`;
    await admin.query(
      'insert into stripe_events (event_id, type, payload) values ($1, $2, $3::jsonb)',
      [eventId, type, JSON.stringify({ id: eventId, type, data: { object } })],
    );
    return eventId;
  }

  function run(eventId: string): Promise<unknown> {
    const jobKey = stripeEventJobKey(eventId);
    return handler.run({
      id: jobKey,
      name: 'billing.process-event',
      data: { jobKey, eventId },
      attemptsMade: 0,
    });
  }

  async function subscriptionOf(workspaceId: string) {
    const result = await admin.query(
      'select plan_code, status, stripe_customer_id, stripe_subscription_id, cancel_at_period_end, current_period_end from subscriptions where workspace_id = $1',
      [workspaceId],
    );
    return result.rows[0];
  }

  async function eventRow(eventId: string) {
    const result = await admin.query(
      'select processed_at, error from stripe_events where event_id = $1',
      [eventId],
    );
    return result.rows[0];
  }

  it('upgrades the workspace after a completed checkout and clears the entitlement cache', async () => {
    const workspaceId = await seedWorkspace('cus_1');
    await redis.set(entitlementCacheKey(prefix, workspaceId), '{"stale":true}');
    current = snapshot({ workspaceId, customerId: 'cus_1' });
    const eventId = await storeEvent('checkout.session.completed', {
      subscription: 'sub_1',
      customer: 'cus_1',
      client_reference_id: workspaceId,
    });

    await run(eventId);

    expect(await subscriptionOf(workspaceId)).toMatchObject({
      plan_code: 'pro',
      status: 'active',
      stripe_customer_id: 'cus_1',
      stripe_subscription_id: 'sub_1',
      cancel_at_period_end: false,
    });
    expect((await subscriptionOf(workspaceId)).current_period_end).toEqual(PERIOD_END);
    expect((await eventRow(eventId)).processed_at).not.toBeNull();
    expect(await redis.get(entitlementCacheKey(prefix, workspaceId))).toBeNull();
    const audit = await admin.query(
      "select metadata from audit_events where workspace_id = $1 and action = 'billing.plan_changed'",
      [workspaceId],
    );
    expect(audit.rows).toEqual([{ metadata: { from: 'free', to: 'pro', status: 'active' } }]);
  });

  it('processes a redelivered event only once', async () => {
    const workspaceId = await seedWorkspace();
    current = snapshot({ id: 'sub_dup', workspaceId });
    const eventId = await storeEvent('customer.subscription.created', {
      id: 'sub_dup',
      customer: 'cus_1',
      metadata: { workspaceId },
    });
    retrieve.mockClear();

    await run(eventId);
    await run(eventId);

    expect(retrieve).toHaveBeenCalledTimes(1);
    const audit = await admin.query(
      "select 1 from audit_events where workspace_id = $1 and action = 'billing.plan_changed'",
      [workspaceId],
    );
    expect(audit.rowCount).toBe(1);
  });

  it('ends in the latest state when created is processed after updated', async () => {
    const workspaceId = await seedWorkspace();
    const ref = { id: 'sub_order', customer: 'cus_1', metadata: { workspaceId } };
    const created = await storeEvent('customer.subscription.created', ref);
    const updated = await storeEvent('customer.subscription.updated', ref);
    current = snapshot({
      id: 'sub_order',
      workspaceId,
      status: 'past_due',
      cancelAtPeriodEnd: true,
    });

    await run(updated);
    await run(created);

    expect(await subscriptionOf(workspaceId)).toMatchObject({
      plan_code: 'pro',
      status: 'past_due',
      cancel_at_period_end: true,
      stripe_subscription_id: 'sub_order',
    });
  });

  it('ends in the latest state when created is processed before updated', async () => {
    const workspaceId = await seedWorkspace();
    const ref = { id: 'sub_order2', customer: 'cus_1', metadata: { workspaceId } };
    const created = await storeEvent('customer.subscription.created', ref);
    const updated = await storeEvent('customer.subscription.updated', ref);
    current = snapshot({ id: 'sub_order2', workspaceId, cancelAtPeriodEnd: true });

    await run(created);
    await run(updated);

    expect(await subscriptionOf(workspaceId)).toMatchObject({
      plan_code: 'pro',
      status: 'active',
      cancel_at_period_end: true,
    });
  });

  it('moves the workspace to past_due on a failed invoice, found through the customer id', async () => {
    const workspaceId = await seedWorkspace('cus_fail');
    current = snapshot({ id: 'sub_fail', customerId: 'cus_fail', status: 'past_due' });
    const eventId = await storeEvent('invoice.payment_failed', {
      customer: 'cus_fail',
      parent: { subscription_details: { subscription: 'sub_fail' } },
    });

    await run(eventId);

    expect(await subscriptionOf(workspaceId)).toMatchObject({
      plan_code: 'pro',
      status: 'past_due',
    });
  });

  it('returns to the free plan when the subscription is deleted', async () => {
    const customerId = `cus_${randomUUID()}`;
    const workspaceId = await seedWorkspace(customerId);
    current = snapshot({ id: 'sub_del', workspaceId, customerId });
    await run(
      await storeEvent('customer.subscription.created', {
        id: 'sub_del',
        customer: 'cus_1',
        metadata: { workspaceId },
      }),
    );
    current = snapshot({ id: 'sub_del', workspaceId, customerId, status: 'canceled' });

    await run(
      await storeEvent('customer.subscription.deleted', {
        id: 'sub_del',
        customer: 'cus_1',
        metadata: { workspaceId },
      }),
    );

    expect(await subscriptionOf(workspaceId)).toMatchObject({
      plan_code: 'free',
      status: 'canceled',
      stripe_subscription_id: null,
      cancel_at_period_end: false,
    });
  });

  it('ignores a canceled subscription that is no longer the current one', async () => {
    const customerId = `cus_${randomUUID()}`;
    const workspaceId = await seedWorkspace(customerId);
    current = snapshot({ id: 'sub_new', workspaceId, customerId });
    await run(
      await storeEvent('customer.subscription.created', {
        id: 'sub_new',
        customer: 'cus_1',
        metadata: { workspaceId },
      }),
    );
    current = snapshot({ id: 'sub_old', workspaceId, customerId, status: 'canceled' });

    await run(
      await storeEvent('customer.subscription.deleted', {
        id: 'sub_old',
        customer: 'cus_1',
        metadata: { workspaceId },
      }),
    );

    expect(await subscriptionOf(workspaceId)).toMatchObject({
      plan_code: 'pro',
      status: 'active',
      stripe_subscription_id: 'sub_new',
    });
  });

  it('records the error and rethrows when the price maps to no plan', async () => {
    const workspaceId = await seedWorkspace();
    current = snapshot({ id: 'sub_bad', workspaceId, priceId: 'price_unknown' });
    const eventId = await storeEvent('customer.subscription.created', {
      id: 'sub_bad',
      customer: 'cus_1',
      metadata: { workspaceId },
    });

    await expect(run(eventId)).rejects.toThrow(/price_unknown/);

    const row = await eventRow(eventId);
    expect(row.processed_at).toBeNull();
    expect(row.error).toMatch(/price_unknown/);
    expect(await subscriptionOf(workspaceId)).toMatchObject({ plan_code: 'free' });
  });

  it('marks an event processed when its workspace cannot be resolved', async () => {
    current = snapshot({ id: 'sub_ghost', customerId: 'cus_ghost' });
    const eventId = await storeEvent('customer.subscription.updated', {
      id: 'sub_ghost',
      customer: 'cus_ghost',
    });

    await run(eventId);

    const row = await eventRow(eventId);
    expect(row.processed_at).not.toBeNull();
    expect(row.error).toMatch(/workspace/);
  });

  it('refuses a subscription whose customer differs from the workspace customer', async () => {
    const workspaceId = await seedWorkspace('cus_owner');
    current = snapshot({ id: 'sub_x', customerId: 'cus_attacker', workspaceId });
    const eventId = await storeEvent('customer.subscription.created', {
      id: 'sub_x',
      customer: 'cus_attacker',
      metadata: { workspaceId },
    });

    await run(eventId);

    expect(await subscriptionOf(workspaceId)).toMatchObject({ plan_code: 'free' });
    expect((await eventRow(eventId)).error).toMatch(/customer/);
  });

  it('ignores an active event for a different subscription than the current one', async () => {
    const workspaceId = await seedWorkspace();
    current = snapshot({ id: 'sub_first', workspaceId });
    await run(
      await storeEvent('customer.subscription.created', {
        id: 'sub_first',
        customer: 'x',
        metadata: { workspaceId },
      }),
    );
    current = snapshot({ id: 'sub_second', workspaceId });

    await run(
      await storeEvent('customer.subscription.created', {
        id: 'sub_second',
        customer: 'x',
        metadata: { workspaceId },
      }),
    );

    expect(await subscriptionOf(workspaceId)).toMatchObject({
      stripe_subscription_id: 'sub_first',
    });
  });

  it('refuses a workspace that has no customer yet', async () => {
    const workspaceId = randomUUID();
    await admin.query('insert into workspaces (id, name, slug) values ($1, $2, $3)', [
      workspaceId,
      'No customer',
      `nc-${workspaceId}`,
    ]);
    await admin.query("insert into subscriptions (workspace_id, plan_code) values ($1, 'free')", [
      workspaceId,
    ]);
    current = snapshot({ id: 'sub_nc', workspaceId });
    const eventId = await storeEvent('customer.subscription.created', {
      id: 'sub_nc',
      customer: 'x',
      metadata: { workspaceId },
    });

    await run(eventId);

    expect(await subscriptionOf(workspaceId)).toMatchObject({ plan_code: 'free' });
    expect((await eventRow(eventId)).error).toMatch(/customer/);
  });

  it('marks unrelated event types processed without calling Stripe', async () => {
    const eventId = await storeEvent('charge.succeeded', { id: 'ch_1' });
    retrieve.mockClear();

    await run(eventId);

    expect(retrieve).not.toHaveBeenCalled();
    expect((await eventRow(eventId)).processed_at).not.toBeNull();
  });
});
