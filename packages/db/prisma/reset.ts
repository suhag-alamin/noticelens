import pg from 'pg';

const RESET_SQL = `
do $$
declare r record;
begin
  for r in
    select relname, relkind from pg_class
    where relnamespace = 'public'::regnamespace and relowner = current_user::regrole and relkind in ('r', 'm', 'v')
  loop
    execute format('drop %s %I cascade',
      case r.relkind when 'm' then 'materialized view' when 'v' then 'view' else 'table' end, r.relname);
  end loop;
  for r in
    select typname from pg_type
    where typnamespace = 'public'::regnamespace and typtype = 'e' and typowner = current_user::regrole
  loop
    execute format('drop type %I cascade', r.typname);
  end loop;
  drop schema if exists app cascade;
end $$`;

async function main(): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') throw new Error('db:reset is disabled in production');
  const url = process.env['DATABASE_URL_MIGRATOR'];
  if (!url) throw new Error('DATABASE_URL_MIGRATOR is required');
  const host = new URL(url).hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocal && process.env['ALLOW_DB_RESET'] !== '1') {
    throw new Error('db:reset only runs against a local database unless ALLOW_DB_RESET=1');
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(RESET_SQL);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
