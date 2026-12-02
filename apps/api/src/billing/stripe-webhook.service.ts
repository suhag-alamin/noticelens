import { Inject, Injectable } from '@nestjs/common';
import type pg from 'pg';
import type { Env } from '../config/env';
import { ApiError } from '../errors/api-error';
import { BILLING_QUEUE, ENV, PG_POOL, STRIPE_GATEWAY } from '../tokens';
import type { BillingQueueProducer } from './billing-queue.producer';
import { type StripeGateway, SignatureVerificationFailed } from './stripe-gateway';

@Injectable()
export class StripeWebhookService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(STRIPE_GATEWAY) private readonly gateway: StripeGateway | null,
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(BILLING_QUEUE) private readonly queue: BillingQueueProducer,
  ) {}

  async ingest(rawBody: Buffer | undefined, signature: string | undefined): Promise<void> {
    const secret = this.env.STRIPE_WEBHOOK_SECRET;
    if (!this.gateway || !secret) throw new ApiError('INTERNAL', 'Billing is not configured.');
    if (!rawBody || !signature) {
      throw new ApiError('INVALID_SIGNATURE', 'Missing webhook signature.');
    }

    const event = this.verify(this.gateway, rawBody, signature, secret);

    const inserted = await this.pool.query(
      `insert into stripe_events (event_id, type, payload) values ($1, $2, $3::jsonb)
       on conflict (event_id) do nothing returning event_id`,
      [event.id, event.type, JSON.stringify(event.payload)],
    );
    if (inserted.rowCount === 0 && (await this.isProcessed(event.id))) return;

    await this.queue.enqueue(event.id);
  }

  private verify(gateway: StripeGateway, rawBody: Buffer, signature: string, secret: string) {
    try {
      return gateway.verifyEvent(rawBody, signature, secret);
    } catch (error) {
      if (error instanceof SignatureVerificationFailed) {
        throw new ApiError('INVALID_SIGNATURE', 'Webhook signature verification failed.');
      }
      throw error;
    }
  }

  private async isProcessed(eventId: string): Promise<boolean> {
    const result = await this.pool.query<{ processed_at: Date | null }>(
      'select processed_at from stripe_events where event_id = $1',
      [eventId],
    );
    return result.rows[0]?.processed_at != null;
  }
}
