import { randomUUID } from 'node:crypto';
import { Controller, HttpCode, Post } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import Stripe from 'stripe';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../src/auth/auth.module';
import { BillingModule } from '../src/billing/billing.module';
import { EntitlementService } from '../src/billing/entitlement.service';
import { RequiresEntitlement } from '../src/billing/requires-entitlement';
import { RealStripeGateway } from '../src/billing/stripe-gateway';
import { STRIPE_GATEWAY } from '../src/tokens';
import { WorkspaceGuard } from '../src/workspaces/workspace.guard';
import { WorkspaceContextInterceptor, WorkspaceScope } from '../src/workspaces/workspace-scope';
import {
  type AuthHarness,
  type RegisteredUser,
  bootAuthApp,
  registerVerified,
} from './helpers/auth-harness';
import { seedWorkspace } from './helpers/workspace-fixtures';

const WEBHOOK_SECRET = 'whsec_integration_test_secret';
const WEBHOOK_PATH = '/api/v1/webhooks/stripe';
const FREE_ASK_LIMIT = 10;
const CONCURRENT_REQUESTS = 50;

class FakeStripeGateway extends RealStripeGateway {
  readonly customers: string[] = [];
  readonly checkouts: { priceId: string; customerId: string }[] = [];
  readonly portals: string[] = [];

  constructor() {
    super('sk_test_fake');
  }

  override async createCustomer(): Promise<{ id: string }> {
    const id = `cus_${randomUUID().slice(0, 8)}`;
    this.customers.push(id);
    return { id };
  }

  override async createCheckoutSession(params: {
    customerId: string;
    priceId: string;
  }): Promise<{ url: string }> {
    this.checkouts.push({ priceId: params.priceId, customerId: params.customerId });
    return { url: 'https://checkout.stripe.test/session' };
  }

  override async createPortalSession(params: { customerId: string }): Promise<{ url: string }> {
    this.portals.push(params.customerId);
    return { url: 'https://billing.stripe.test/portal' };
  }
}

@Controller()
class EntitlementProbeController {
  @Post('w/:workspaceId/probe/ask')
  @HttpCode(200)
  @RequiresEntitlement('chat_questions')
  @WorkspaceScope()
  ask(): { ok: true } {
    return { ok: true };
  }
}

function signedEvent(
  id: string,
  overrides: { secret?: string; timestamp?: number } = {},
): { payload: string; signature: string } {
  const payload = JSON.stringify({ id, object: 'event', type: 'customer.subscription.updated' });
  const signature = new Stripe('sk_test_fake').webhooks.generateTestHeaderString({
    payload,
    secret: overrides.secret ?? WEBHOOK_SECRET,
    ...(overrides.timestamp === undefined ? {} : { timestamp: overrides.timestamp }),
  });
  return { payload, signature };
}

describe('billing', () => {
  let harness: AuthHarness;
  let gateway: FakeStripeGateway;
  let owner: RegisteredUser;
  let queue: Queue;
  let queueConnection: Redis;
  let workspaceId: string;

  beforeAll(async () => {
    gateway = new FakeStripeGateway();
    harness = await bootAuthApp(
      { STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET },
      {
        imports: [AuthModule, BillingModule],
        controllers: [EntitlementProbeController],
        providers: [WorkspaceGuard, WorkspaceContextInterceptor],
        overrideProviders: [{ token: STRIPE_GATEWAY, value: gateway }],
      },
    );
    queueConnection = new Redis(harness.env.REDIS_URL, { maxRetriesPerRequest: null });
    queue = new Queue('billing', { connection: queueConnection, prefix: harness.env.QUEUE_PREFIX });
    owner = await registerVerified(harness);
    workspaceId = (await seedWorkspace(harness, { [owner.userId]: 'owner' })).id;
    await harness.admin.query(
      "update plans set stripe_price_id = 'price_pro_test' where code = 'pro'",
    );
  });

  afterAll(async () => {
    await queue.close();
    queueConnection.disconnect();
    await harness.close();
  });

  async function postWebhook(payload: string, signature?: string) {
    return harness.client().send('POST', WEBHOOK_PATH, {
      csrf: false,
      headers: {
        'content-type': 'application/json',
        ...(signature === undefined ? {} : { 'stripe-signature': signature }),
      },
      rawBody: payload,
    });
  }

  async function storedEvents(eventId: string): Promise<number> {
    const result = await harness.admin.query('select 1 from stripe_events where event_id = $1', [
      eventId,
    ]);
    return result.rowCount ?? 0;
  }

  describe('webhook', () => {
    it('rejects a bad signature with 400 and stores nothing', async () => {
      const id = `evt_bad_${randomUUID()}`;
      const { payload } = signedEvent(id, { secret: 'whsec_wrong' });
      const { signature } = signedEvent(id, { secret: 'whsec_wrong' });

      const res = await postWebhook(payload, signature);

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'INVALID_SIGNATURE' } });
      expect(await storedEvents(id)).toBe(0);
    });

    it('rejects a missing signature header', async () => {
      const res = await postWebhook(signedEvent(`evt_none_${randomUUID()}`).payload);

      expect(res.status).toBe(400);
    });

    it('rejects a valid signature with a stale timestamp', async () => {
      const id = `evt_stale_${randomUUID()}`;
      const stale = Math.floor(Date.now() / 1000) - 3600;
      const { payload, signature } = signedEvent(id, { timestamp: stale });

      const res = await postWebhook(payload, signature);

      expect(res.status).toBe(400);
      expect(await storedEvents(id)).toBe(0);
    });

    it('stores a verified event and enqueues exactly one job, even when delivered twice', async () => {
      const id = `evt_ok_${randomUUID()}`;
      const { payload, signature } = signedEvent(id);

      const first = await postWebhook(payload, signature);
      const second = await postWebhook(payload, signature);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(await storedEvents(id)).toBe(1);
      const job = await queue.getJob(`stripe-${id}`);
      expect(job?.data).toEqual({ jobKey: `stripe-${id}`, eventId: id });
      expect(job?.name).toBe('billing.process-event');
    });

    it('does not enqueue again once the event is processed', async () => {
      const id = `evt_done_${randomUUID()}`;
      const { payload, signature } = signedEvent(id);
      await postWebhook(payload, signature);
      await harness.admin.query(
        'update stripe_events set processed_at = now() where event_id = $1',
        [id],
      );
      await (await queue.getJob(`stripe-${id}`))?.remove();

      const res = await postWebhook(payload, signature);

      expect(res.status).toBe(200);
      expect(await queue.getJob(`stripe-${id}`)).toBeUndefined();
    });

    it('re-enqueues an unprocessed event that is delivered again', async () => {
      const id = `evt_retry_${randomUUID()}`;
      const { payload, signature } = signedEvent(id);
      await postWebhook(payload, signature);
      await (await queue.getJob(`stripe-${id}`))?.remove();

      await postWebhook(payload, signature);

      expect(await queue.getJob(`stripe-${id}`)).toBeDefined();
    });
  });

  describe('billing endpoints', () => {
    it('returns the plan, seats and usage to a viewer', async () => {
      const viewer = await registerVerified(harness);
      const id = (await seedWorkspace(harness, { [viewer.userId]: 'viewer' })).id;

      const res = await viewer.client.send('GET', `/api/v1/w/${id}/billing`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        plan: 'free',
        status: 'active',
        hasCustomer: false,
        seats: { used: 1, limit: 1 },
        usage: [
          { metric: 'chat_questions', used: 0, limit: FREE_ASK_LIMIT },
          { metric: 'bid_assist', used: 0, limit: 3 },
        ],
      });
    });

    it('lets only the owner start checkout', async () => {
      const admin = await registerVerified(harness);
      const id = (await seedWorkspace(harness, { [admin.userId]: 'admin' })).id;

      const res = await admin.client.send('POST', `/api/v1/w/${id}/billing/checkout`, {
        body: { planCode: 'pro' },
      });

      expect(res.status).toBe(403);
    });

    it('creates a customer once and returns the checkout url to the owner', async () => {
      const first = await owner.client.send('POST', `/api/v1/w/${workspaceId}/billing/checkout`, {
        body: { planCode: 'pro' },
      });
      const second = await owner.client.send('POST', `/api/v1/w/${workspaceId}/billing/checkout`, {
        body: { planCode: 'pro' },
      });

      expect(first.status).toBe(200);
      expect(first.body).toEqual({ url: 'https://checkout.stripe.test/session' });
      expect(second.status).toBe(200);
      expect(gateway.customers).toHaveLength(1);
      expect(gateway.checkouts.at(-1)?.priceId).toBe('price_pro_test');
    });

    it('rejects an unknown plan code', async () => {
      const res = await owner.client.send('POST', `/api/v1/w/${workspaceId}/billing/checkout`, {
        body: { planCode: 'free' },
      });

      expect(res.status).toBe(422);
    });

    it('opens the portal for a workspace that has a customer', async () => {
      const res = await owner.client.send('POST', `/api/v1/w/${workspaceId}/billing/portal`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ url: 'https://billing.stripe.test/portal' });
    });

    it('refuses the portal when there is no billing account yet', async () => {
      const lonely = await registerVerified(harness);
      const id = (await seedWorkspace(harness, { [lonely.userId]: 'owner' })).id;

      const res = await lonely.client.send('POST', `/api/v1/w/${id}/billing/portal`);

      expect(res.status).toBe(409);
    });

    it('sends an existing subscriber to the portal instead of a second checkout', async () => {
      await harness.admin.query(
        "update subscriptions set stripe_subscription_id = 'sub_existing_1' where workspace_id = $1",
        [workspaceId],
      );

      const res = await owner.client.send('POST', `/api/v1/w/${workspaceId}/billing/checkout`, {
        body: { planCode: 'pro' },
      });

      expect(res.status).toBe(409);
      await harness.admin.query(
        'update subscriptions set stripe_subscription_id = null where workspace_id = $1',
        [workspaceId],
      );
    });
  });

  describe('seat limit', () => {
    async function ownedWorkspace(planCode: 'free' | 'pro') {
      const user = await registerVerified(harness);
      const id = (await seedWorkspace(harness, { [user.userId]: 'owner' }, planCode)).id;
      return { user, id };
    }

    const invite = (client: RegisteredUser['client'], id: string, email: string) =>
      client.send('POST', `/api/v1/w/${id}/invites`, { body: { email, role: 'member' } });

    it('blocks an invite on the free plan with an upgrade url', async () => {
      const { user, id } = await ownedWorkspace('free');

      const res = await invite(user.client, id, 'free-invitee@example.com');

      expect(res.status).toBe(402);
      expect(res.body).toMatchObject({
        error: {
          code: 'PLAN_LIMIT_REACHED',
          details: {
            metric: 'seats',
            limit: 1,
            upgradeUrl: 'http://localhost:3000/app/settings/billing',
          },
        },
      });
    });

    it('counts pending invites against the seats and lets a re-invite replace its own', async () => {
      const { user, id } = await ownedWorkspace('pro');

      const first = await invite(user.client, id, 'a@example.com');
      const again = await invite(user.client, id, 'a@example.com');
      const second = await invite(user.client, id, 'b@example.com');
      const third = await invite(user.client, id, 'c@example.com');

      expect([first.status, again.status, second.status]).toEqual([201, 201, 201]);
      expect(third.status).toBe(402);
    });
  });

  describe('entitlements', () => {
    async function freshWorkspace(planCode: 'free' | 'pro' = 'free') {
      const user = await registerVerified(harness);
      const id = (await seedWorkspace(harness, { [user.userId]: 'member' })).id;
      await harness.admin.query('update subscriptions set plan_code = $1 where workspace_id = $2', [
        planCode,
        id,
      ]);
      return { user, id };
    }

    it('allows exactly the limit under 50 concurrent requests', async () => {
      const { user, id } = await freshWorkspace();
      const service = harness.app.get(EntitlementService);

      const results = await Promise.allSettled(
        Array.from({ length: CONCURRENT_REQUESTS }, () =>
          service.check({ workspaceId: id, userId: user.userId }, 'chat_questions'),
        ),
      );

      const allowed = results.filter((r) => r.status === 'fulfilled');
      const denied = results.filter((r) => r.status === 'rejected');
      expect(allowed).toHaveLength(FREE_ASK_LIMIT);
      expect(denied).toHaveLength(CONCURRENT_REQUESTS - FREE_ASK_LIMIT);
      const stored = await harness.admin.query(
        "select count from usage_counters where workspace_id = $1 and metric = 'chat_questions'",
        [id],
      );
      expect(stored.rows[0]?.count).toBe(FREE_ASK_LIMIT);
    });

    it('answers 402 with an upgrade url once the limit is reached', async () => {
      const { user, id } = await freshWorkspace();
      for (let i = 0; i < FREE_ASK_LIMIT; i += 1) {
        const ok = await user.client.send('POST', `/api/v1/w/${id}/probe/ask`);
        expect(ok.status).toBe(200);
      }

      const res = await user.client.send('POST', `/api/v1/w/${id}/probe/ask`);

      expect(res.status).toBe(402);
      expect(res.body).toMatchObject({
        error: {
          code: 'PLAN_LIMIT_REACHED',
          details: {
            metric: 'chat_questions',
            limit: FREE_ASK_LIMIT,
            upgradeUrl: 'http://localhost:3000/app/settings/billing',
          },
        },
      });
    });

    it('does not consume the allowance for a non member', async () => {
      const { id } = await freshWorkspace();
      const stranger = await registerVerified(harness);

      const res = await stranger.client.send('POST', `/api/v1/w/${id}/probe/ask`);

      expect(res.status).toBe(404);
      const stored = await harness.admin.query(
        'select 1 from usage_counters where workspace_id = $1',
        [id],
      );
      expect(stored.rowCount).toBe(0);
    });

    it('applies the higher limit after the plan changes and the cache is cleared', async () => {
      const { user, id } = await freshWorkspace();
      const service = harness.app.get(EntitlementService);
      const scope = { workspaceId: id, userId: user.userId };
      for (let i = 0; i < FREE_ASK_LIMIT; i += 1) await service.check(scope, 'chat_questions');
      await expect(service.check(scope, 'chat_questions')).rejects.toMatchObject({
        code: 'PLAN_LIMIT_REACHED',
      });

      await harness.admin.query(
        "update subscriptions set plan_code = 'pro' where workspace_id = $1",
        [id],
      );
      const redis = new Redis(harness.env.REDIS_URL);
      await redis.del(`${harness.env.QUEUE_PREFIX}:entitlements:${id}`);
      redis.disconnect();

      await expect(service.check(scope, 'chat_questions')).resolves.toBeUndefined();
    });
  });
});
