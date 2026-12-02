import { describe, expect, it, vi } from 'vitest';
import { assertTestKey, ensurePrices, PRICE_SPECS, type PriceClient } from './stripe-setup';

function fakeClient(existing: { id: string; lookup_key: string }[] = []): PriceClient & {
  created: unknown[];
} {
  const created: unknown[] = [];
  return {
    created,
    prices: {
      list: vi.fn(async () => ({ data: existing })),
      create: vi.fn(async (params) => {
        created.push(params);
        return { id: `price_new_${created.length}` };
      }),
    },
  };
}

describe('ensurePrices', () => {
  it('creates a price for each plan when none exist', async () => {
    const client = fakeClient();

    const result = await ensurePrices(client, PRICE_SPECS);

    expect(client.created).toHaveLength(2);
    expect(result).toEqual({ pro: 'price_new_1', team: 'price_new_2' });
  });

  it('reuses prices found by lookup key', async () => {
    const client = fakeClient([{ id: 'price_pro', lookup_key: 'noticelens_pro_monthly' }]);

    const result = await ensurePrices(client, PRICE_SPECS);

    expect(client.created).toHaveLength(1);
    expect(result).toEqual({ pro: 'price_pro', team: 'price_new_1' });
  });

  it('creates nothing on a second run', async () => {
    const client = fakeClient([
      { id: 'price_pro', lookup_key: 'noticelens_pro_monthly' },
      { id: 'price_team', lookup_key: 'noticelens_team_monthly' },
    ]);

    await ensurePrices(client, PRICE_SPECS);

    expect(client.created).toHaveLength(0);
  });
});

describe('assertTestKey', () => {
  it('accepts test mode keys', () => {
    expect(() => assertTestKey('sk_test_abc')).not.toThrow();
  });

  it('rejects live keys and empty values', () => {
    expect(() => assertTestKey('sk_live_abc')).toThrow(/test mode/);
    expect(() => assertTestKey(undefined)).toThrow(/STRIPE_SECRET_KEY/);
  });
});
