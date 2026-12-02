import Stripe from 'stripe';

export interface SubscriptionSnapshot {
  id: string;
  customerId: string | null;
  status: string;
  priceId: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  workspaceId: string | null;
}

export interface SubscriptionSource {
  retrieve(subscriptionId: string): Promise<SubscriptionSnapshot>;
}

const MS_PER_SECOND = 1000;

export class StripeSubscriptionSource implements SubscriptionSource {
  private readonly stripe: Stripe;

  constructor(secretKey: string) {
    this.stripe = new Stripe(secretKey);
  }

  async retrieve(subscriptionId: string): Promise<SubscriptionSnapshot> {
    const subscription = await this.stripe.subscriptions.retrieve(subscriptionId);
    const item = subscription.items.data[0];
    const customer = subscription.customer;
    return {
      id: subscription.id,
      customerId: typeof customer === 'string' ? customer : (customer?.id ?? null),
      status: subscription.status,
      priceId: item?.price.id ?? null,
      currentPeriodEnd: item ? new Date(item.current_period_end * MS_PER_SECOND) : null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      workspaceId: subscription.metadata['workspaceId'] ?? null,
    };
  }
}
