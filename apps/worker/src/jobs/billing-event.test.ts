import { describe, expect, it } from 'vitest';
import { extractRef, mapStatus } from './billing-event';

describe('extractRef', () => {
  it('reads the subscription events', () => {
    const ref = extractRef('customer.subscription.updated', {
      id: 'sub_1',
      customer: 'cus_1',
      metadata: { workspaceId: 'ws-1' },
    });

    expect(ref).toEqual({ subscriptionId: 'sub_1', customerId: 'cus_1', workspaceId: 'ws-1' });
  });

  it('reads a completed checkout session', () => {
    const ref = extractRef('checkout.session.completed', {
      subscription: 'sub_2',
      customer: 'cus_2',
      client_reference_id: 'ws-2',
    });

    expect(ref).toEqual({ subscriptionId: 'sub_2', customerId: 'cus_2', workspaceId: 'ws-2' });
  });

  it('reads the subscription of a failed invoice from the legacy field', () => {
    const ref = extractRef('invoice.payment_failed', { subscription: 'sub_3', customer: 'cus_3' });

    expect(ref).toEqual({ subscriptionId: 'sub_3', customerId: 'cus_3', workspaceId: null });
  });

  it('reads the subscription of a failed invoice from the parent details', () => {
    const ref = extractRef('invoice.payment_failed', {
      customer: { id: 'cus_4' },
      parent: { subscription_details: { subscription: 'sub_4' } },
    });

    expect(ref).toEqual({ subscriptionId: 'sub_4', customerId: 'cus_4', workspaceId: null });
  });

  it('returns null for event types it does not handle', () => {
    expect(extractRef('charge.succeeded', { id: 'ch_1' })).toBeNull();
  });
});

describe('mapStatus', () => {
  it.each([
    ['active', 'active'],
    ['trialing', 'trialing'],
    ['past_due', 'past_due'],
    ['unpaid', 'past_due'],
    ['canceled', 'canceled'],
    ['incomplete_expired', 'canceled'],
  ])('maps %s to %s', (stripeStatus, expected) => {
    expect(mapStatus(stripeStatus)).toBe(expected);
  });

  it('ignores incomplete and unknown statuses', () => {
    expect(mapStatus('incomplete')).toBeNull();
    expect(mapStatus('paused-ish')).toBeNull();
  });
});
