import pg from 'pg';
import { z } from 'zod';
import { fakeEmbedding } from '../src/fake-embedding';
import { PLAN_SEEDS, buildSeedTenders, type TenderSeed } from '../src/seed-data';
import { toVectorLiteral } from '../src/vector';
import { idOf, insertRow, insertRowQuietly, type Row } from '../src/sql-rows';

const DEMO_USER_ID = 'demo_user';
const DEMO_WORKSPACE_ID = '0195f3f0-0000-7000-8000-00000000d3a0';
const DEMO_SLUG = 'demo';

const DEFAULT_INGEST_CPV = ['72', '48', '79', '71'];
const csv = (field: string) =>
  z
    .string()
    .optional()
    .transform((value) => {
      const items = value?.split(',').map((item) => item.trim()).filter(Boolean);
      return items && items.length > 0 ? items : undefined;
    })
    .pipe(z.array(z.string().regex(field === 'cpv' ? /^\d{2,8}$/ : /^[A-Z]{2}$/, `invalid ${field} entry`)).optional());

const envSchema = z.object({
  DATABASE_URL_MIGRATOR: z.url(),
  INGEST_SCOPE_CPV: csv('cpv'),
  INGEST_SCOPE_COUNTRIES: csv('country'),
});

async function seedIngestSource(db: pg.Client, env: z.infer<typeof envSchema>): Promise<void> {
  const cpv = env.INGEST_SCOPE_CPV;
  const countries = env.INGEST_SCOPE_COUNTRIES;
  const scope = { cpvPrefixes: cpv ?? DEFAULT_INGEST_CPV, countries: countries ?? [] };
  const onConflict = cpv || countries ? 'do update set scope = excluded.scope' : 'do nothing';
  await db.query(`insert into ingest_sources (code, scope) values ('ted', $1) on conflict (code) ${onConflict}`, [scope]);
}

async function seedPlans(db: pg.Client): Promise<void> {
  for (const plan of PLAN_SEEDS) {
    await db.query(
      `insert into plans (code, name, price_cents, limits) values ($1, $2, $3, $4)
       on conflict (code) do update set name = excluded.name, price_cents = excluded.price_cents, limits = excluded.limits`,
      [plan.code, plan.name, plan.priceCents, plan.limits],
    );
  }
}

async function seedDemoWorkspace(db: pg.Client): Promise<void> {
  await db.query(
    `insert into users (id, email, name) values ($1, 'demo@noticelens.test', 'Demo User') on conflict (id) do nothing`,
    [DEMO_USER_ID],
  );
  await db.query('begin');
  try {
    await db.query(
      "select set_config('app.workspace_id', $1, true), set_config('app.user_id', $2, true)",
      [DEMO_WORKSPACE_ID, DEMO_USER_ID],
    );
    const created = await db.query(
      `insert into workspaces (id, name, slug, country, team_size) values ($1, 'Demo Workspace', $2, 'DE', '2-10')
       on conflict do nothing`,
      [DEMO_WORKSPACE_ID, DEMO_SLUG],
    );
    if (created.rowCount === 1) {
      await insertRow(db, 'memberships', {
        workspace_id: DEMO_WORKSPACE_ID,
        user_id: DEMO_USER_ID,
        role: 'owner',
      });
      await insertRow(db, 'subscriptions', { workspace_id: DEMO_WORKSPACE_ID, plan_code: 'free' });
      const profile = await insertRow(db, 'company_profiles', {
        workspace_id: DEMO_WORKSPACE_ID,
        name: 'Demo Profile',
      });
      const version = await insertRow(db, 'profile_versions', {
        workspace_id: DEMO_WORKSPACE_ID,
        profile_id: idOf(profile),
        version: 1,
        fields: {
          services: ['software development', 'IT consulting'],
          sectors: ['public administration'],
        },
        preferences: { countries: ['DE', 'NL'], cpvCodes: ['72000000'] },
        embedding: toVectorLiteral(fakeEmbedding('demo-profile')),
        created_by: DEMO_USER_ID,
      });
      await db.query('update company_profiles set current_version_id = $1 where id = $2', [
        idOf(version),
        idOf(profile),
      ]);
    }
    await db.query('commit');
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
}

async function findOrCreateBuyer(db: pg.Client, country: string, name: string): Promise<string> {
  const normalized = name.toLowerCase();
  const inserted = await db.query<Row>(
    `insert into buyers (country, name, normalized_name) values ($1, $2, $3)
     on conflict (country, normalized_name) do nothing returning id`,
    [country, name, normalized],
  );
  if (inserted.rows[0]) return idOf(inserted.rows[0]);
  const existing = await db.query<Row>(
    'select id from buyers where country = $1 and normalized_name = $2',
    [country, normalized],
  );
  const row = existing.rows[0];
  if (!row) throw new Error(`buyer ${name} (${country}) vanished after conflict`);
  return idOf(row);
}

async function seedTenders(db: pg.Client): Promise<number> {
  let created = 0;
  for (const tender of buildSeedTenders()) {
    await db.query('begin');
    try {
      created += await seedTender(db, tender);
      await db.query('commit');
    } catch (error) {
      await db.query('rollback');
      throw error;
    }
  }
  return created;
}

async function seedTender(db: pg.Client, tender: TenderSeed): Promise<number> {
  const buyerId = await findOrCreateBuyer(db, tender.buyer.country, tender.buyer.name);
  const inserted = await db.query<Row>(
    `insert into tenders (ted_publication_number, buyer_id) values ($1, $2)
       on conflict (ted_publication_number) do nothing returning id`,
    [tender.publicationNumber, buyerId],
  );
  const tenderRow = inserted.rows[0];
  if (!tenderRow) return 0;
  const version = await insertRow(db, 'tender_versions', {
    tender_id: idOf(tenderRow),
    content_hash: `seed-${tender.publicationNumber}`,
    raw: { source: 'seed' },
    notice_type: 'cn-standard',
    procedure_type: 'open',
    original_language: 'en',
    title_original: tender.title,
    description_original: tender.description,
    title_en: tender.title,
    description_en: tender.description,
    cpv_codes: tender.cpvCodes,
    nuts_codes: [],
    country: tender.country,
    estimated_value_cents: tender.valueCents,
    currency: 'EUR',
    published_at: tender.publishedAt,
    deadline_at: tender.deadlineAt,
    ted_url: `https://ted.europa.eu/en/notice/-/detail/${tender.publicationNumber}`,
    pipeline_state: 'embedded',
  });
  for (const [ord, chunk] of tender.chunks.entries()) {
    await insertRowQuietly(db, 'tender_chunks', {
      tender_version_id: idOf(version),
      ord,
      section: chunk.section,
      content: chunk.content,
      char_start: 0,
      char_end: chunk.content.length,
      embedding: toVectorLiteral(fakeEmbedding(`${tender.publicationNumber}:${ord}`)),
    });
  }
  return 1;
}

async function main(): Promise<void> {
  const env = envSchema.parse(process.env);
  const db = new pg.Client({ connectionString: env.DATABASE_URL_MIGRATOR });
  await db.connect();
  try {
    await seedPlans(db);
    await seedIngestSource(db, env);
    await seedDemoWorkspace(db);
    const created = await seedTenders(db);
    await db.query('refresh materialized view insights_weekly');
    process.stdout.write(`seed complete, ${created} new tenders\n`);
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
