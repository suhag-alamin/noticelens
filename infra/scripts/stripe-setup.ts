import { pathToFileURL } from 'node:url';
import pg from 'pg';
import Stripe from 'stripe';

export interface PriceSpec {
  planCode: 'pro' | 'team';
  name: string;
  unitAmount: number;
  lookupKey: string;
  envKey: string;
}

export const PRICE_SPECS: readonly PriceSpec[] = [
  {
    planCode: 'pro',
    name: 'TenderLens Pro',
    unitAmount: 2900,
    lookupKey: 'tenderlens_pro_monthly',
    envKey: 'STRIPE_PRICE_PRO',
  },
  {
    planCode: 'team',
    name: 'TenderLens Team',
    unitAmount: 7900,
    lookupKey: 'tenderlens_team_monthly',
    envKey: 'STRIPE_PRICE_TEAM',
  },
];

export interface PriceClient {
  prices: {
    list(params: { lookup_keys: string[]; active: boolean }): PromiseLike<{
      data: { id: string; lookup_key: string | null }[];
    }>;
    create(params: {
      currency: string;
      unit_amount: number;
      recurring: { interval: 'month' };
      lookup_key: string;
      product_data: { name: string; metadata: Record<string, string> };
    }): PromiseLike<{ id: string }>;
  };
}

export function assertTestKey(key: string | undefined): asserts key is string {
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  if (!/^(sk|rk)_test_/.test(key))
    throw new Error('Refusing to run: STRIPE_SECRET_KEY is not a test mode key');
}

export async function ensurePrices(
  client: PriceClient,
  specs: readonly PriceSpec[],
): Promise<Record<PriceSpec['planCode'], string>> {
  const found = await client.prices.list({
    lookup_keys: specs.map((spec) => spec.lookupKey),
    active: true,
  });
  const byKey = new Map(found.data.map((price) => [price.lookup_key, price.id]));
  const entries: [PriceSpec['planCode'], string][] = [];
  for (const spec of specs) {
    const existing = byKey.get(spec.lookupKey);
    const id =
      existing ??
      (
        await client.prices.create({
          currency: 'eur',
          unit_amount: spec.unitAmount,
          recurring: { interval: 'month' },
          lookup_key: spec.lookupKey,
          product_data: { name: spec.name, metadata: { planCode: spec.planCode } },
        })
      ).id;
    entries.push([spec.planCode, id]);
  }
  return Object.fromEntries(entries) as Record<PriceSpec['planCode'], string>;
}

async function main(): Promise<void> {
  const secretKey = process.env['STRIPE_SECRET_KEY'];
  assertTestKey(secretKey);
  const databaseUrl = process.env['DATABASE_URL_MIGRATOR'];
  if (!databaseUrl) throw new Error('DATABASE_URL_MIGRATOR is not set');

  const prices = await ensurePrices(new Stripe(secretKey), PRICE_SPECS);

  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    for (const spec of PRICE_SPECS) {
      await pool.query('update plans set stripe_price_id = $1 where code = $2', [
        prices[spec.planCode],
        spec.planCode,
      ]);
    }
  } finally {
    await pool.end();
  }

  for (const spec of PRICE_SPECS) process.stdout.write(`${spec.envKey}=${prices[spec.planCode]}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
