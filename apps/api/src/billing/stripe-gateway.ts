import Stripe from 'stripe';

export interface VerifiedStripeEvent {
  id: string;
  type: string;
  payload: unknown;
}

export interface StripeGateway {
  createCustomer(
    params: { workspaceId: string; workspaceName: string; email: string },
    idempotencyKey: string,
  ): Promise<{ id: string }>;
  createCheckoutSession(
    params: {
      customerId: string;
      priceId: string;
      workspaceId: string;
      successUrl: string;
      cancelUrl: string;
    },
    idempotencyKey: string,
  ): Promise<{ url: string }>;
  createPortalSession(params: { customerId: string; returnUrl: string }): Promise<{ url: string }>;
  verifyEvent(rawBody: Buffer, signature: string, secret: string): VerifiedStripeEvent;
}

export const WEBHOOK_TOLERANCE_SECONDS = 300;

export class SignatureVerificationFailed extends Error {
  constructor() {
    super('Webhook signature verification failed');
    this.name = 'SignatureVerificationFailed';
  }
}

export class RealStripeGateway implements StripeGateway {
  private readonly stripe: Stripe;

  constructor(secretKey: string) {
    this.stripe = new Stripe(secretKey);
  }

  async createCustomer(
    params: { workspaceId: string; workspaceName: string; email: string },
    idempotencyKey: string,
  ): Promise<{ id: string }> {
    const customer = await this.stripe.customers.create(
      {
        name: params.workspaceName,
        email: params.email,
        metadata: { workspaceId: params.workspaceId },
      },
      { idempotencyKey },
    );
    return { id: customer.id };
  }

  async createCheckoutSession(
    params: {
      customerId: string;
      priceId: string;
      workspaceId: string;
      successUrl: string;
      cancelUrl: string;
    },
    idempotencyKey: string,
  ): Promise<{ url: string }> {
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'subscription',
        customer: params.customerId,
        client_reference_id: params.workspaceId,
        line_items: [{ price: params.priceId, quantity: 1 }],
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        subscription_data: { metadata: { workspaceId: params.workspaceId } },
      },
      { idempotencyKey },
    );
    if (!session.url) throw new Error('Stripe returned a checkout session without a url');
    return { url: session.url };
  }

  async createPortalSession(params: {
    customerId: string;
    returnUrl: string;
  }): Promise<{ url: string }> {
    const session = await this.stripe.billingPortal.sessions.create({
      customer: params.customerId,
      return_url: params.returnUrl,
    });
    return { url: session.url };
  }

  verifyEvent(rawBody: Buffer, signature: string, secret: string): VerifiedStripeEvent {
    try {
      const event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        secret,
        WEBHOOK_TOLERANCE_SECONDS,
      );
      return { id: event.id, type: event.type, payload: event };
    } catch {
      throw new SignatureVerificationFailed();
    }
  }
}
