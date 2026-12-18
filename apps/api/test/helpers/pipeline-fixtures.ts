import { randomUUID } from 'node:crypto';
import type { AuthHarness } from './auth-harness';

export async function seedTender(harness: AuthHarness, title = 'Portal redesign'): Promise<string> {
  const buyer = await harness.admin.query<{ id: string }>(
    'insert into buyers (country, name, normalized_name) values ($1, $2, $3) returning id',
    ['DE', 'Stadt Leipzig', `buyer ${randomUUID()}`],
  );
  const tender = await harness.admin.query<{ id: string }>(
    'insert into tenders (ted_publication_number, buyer_id) values ($1, $2) returning id',
    [`2026-${randomUUID().slice(0, 8)}`, buyer.rows[0]?.id],
  );
  const tenderId = tender.rows[0]?.id ?? '';
  await harness.admin.query(
    `insert into tender_versions (tender_id, content_hash, raw, title_original, title_en, country, cpv_codes,
       currency, published_at, deadline_at, ted_url, pipeline_state)
     values ($1, $2, '{}'::jsonb, $3, $3, 'DE', ARRAY['72212000'], 'EUR', now(),
             now() + interval '30 days', 'https://ted.europa.eu/x', 'embedded')`,
    [tenderId, randomUUID(), title],
  );
  return tenderId;
}
