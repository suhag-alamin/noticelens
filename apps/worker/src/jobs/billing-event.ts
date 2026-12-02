import type { SUB_STATUSES } from '@tenderlens/shared';

export type SubStatus = (typeof SUB_STATUSES)[number];

export interface EventRef {
  subscriptionId: string | null;
  customerId: string | null;
  workspaceId: string | null;
}

type StripeObject = Readonly<Record<string, unknown>>;

const SUBSCRIPTION_EVENTS = [
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
];

function idOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const id = (value as { id?: unknown }).id;
    return typeof id === 'string' ? id : null;
  }
  return null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function nested(value: unknown, ...path: string[]): unknown {
  return path.reduce<unknown>(
    (current, key) =>
      current && typeof current === 'object' ? (current as StripeObject)[key] : undefined,
    value,
  );
}

export function extractRef(type: string, object: StripeObject): EventRef | null {
  if (SUBSCRIPTION_EVENTS.includes(type)) {
    return {
      subscriptionId: idOf(object['id']),
      customerId: idOf(object['customer']),
      workspaceId: text(nested(object, 'metadata', 'workspaceId')),
    };
  }
  if (type === 'checkout.session.completed') {
    return {
      subscriptionId: idOf(object['subscription']),
      customerId: idOf(object['customer']),
      workspaceId: text(object['client_reference_id']),
    };
  }
  if (type === 'invoice.payment_failed') {
    return {
      subscriptionId:
        idOf(object['subscription']) ??
        idOf(nested(object, 'parent', 'subscription_details', 'subscription')),
      customerId: idOf(object['customer']),
      workspaceId: null,
    };
  }
  return null;
}

export function mapStatus(stripeStatus: string): SubStatus | null {
  switch (stripeStatus) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trialing';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    case 'canceled':
    case 'incomplete_expired':
      return 'canceled';
    default:
      return null;
  }
}
