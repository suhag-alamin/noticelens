-- TenderLens reference schema (PostgreSQL 18 + pgvector 0.8)
-- Source of truth for structure and RLS. Prisma schema is derived from this.
-- Better Auth tables (user, session, account, verification, two_factor) are created by its CLI.

create extension if not exists vector;
create extension if not exists citext;

-- Roles (run once as superuser; passwords come from env)
-- create role app_migrator login;  -- owns tables
-- create role app_user login;      -- used by api
-- create role app_worker login;    -- used by worker (writes global tables)

create schema if not exists app;

-- helper: current workspace from transaction-local setting, NULL if unset (fail closed)
create or replace function app.current_workspace() returns uuid
language sql stable as $$ select nullif(current_setting('app.workspace_id', true), '')::uuid $$;

create or replace function app.current_user_id() returns text
language sql stable as $$ select nullif(current_setting('app.user_id', true), '') $$;

-- ===================== platform =====================
create table users (
  id text primary key,                      -- = Better Auth user.id
  email citext not null unique,
  name text,
  avatar_url text,
  timezone text not null default 'Europe/Berlin',
  is_platform_admin boolean not null default false,
  disabled_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table workspaces (
  id uuid primary key default uuidv7(),
  name text not null,
  slug citext not null unique,
  country char(2),
  team_size text,
  logo_file_id uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create type member_role as enum ('owner','admin','member','viewer');
create table memberships (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  role member_role not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table invites (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  email citext not null,
  role member_role not null default 'member',
  token_hash text not null unique,
  invited_by text not null references users(id),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table plans (
  code text primary key,                    -- free, pro, team
  name text not null,
  stripe_price_id text,
  price_cents int not null,
  currency char(3) not null default 'EUR',
  limits jsonb not null
);

create type sub_status as enum ('trialing','active','past_due','canceled');
create table subscriptions (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  plan_code text not null references plans(code),
  status sub_status not null default 'active',
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

create table usage_counters (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric text not null,                     -- chat_questions, bid_assist, alerts
  period_start date not null,
  count int not null default 0,
  primary key (workspace_id, metric, period_start)
);

create table stripe_events (
  event_id text primary key,
  type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);

create table files (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  uploaded_by text not null references users(id),
  storage_key text not null unique,
  original_name text not null,
  mime text not null,
  size_bytes int not null check (size_bytes <= 10485760),
  sha256 text not null,
  created_at timestamptz not null default now()
);

create table audit_events (
  id uuid primary key default uuidv7(),
  workspace_id uuid,
  actor_id text,
  action text not null,
  target_type text,
  target_id text,
  ip inet,
  user_agent text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create or replace function app.block_mutation() returns trigger language plpgsql as $$
begin raise exception 'audit_events is append only'; end $$;
create trigger audit_no_update before update or delete on audit_events for each row execute function app.block_mutation();

create table notifications (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  kind text not null,                       -- match_high, deadline, assigned, mention
  payload jsonb not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (user_id, created_at desc) where read_at is null;

create table outbox (
  id bigint generated always as identity primary key,
  queue text not null,
  job_name text not null,
  job_key text not null unique,             -- deterministic, dedups enqueues
  payload jsonb not null,
  status text not null default 'pending',   -- pending, sent
  available_at timestamptz not null default now(),
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index on outbox (available_at) where status = 'pending';

create table llm_calls (
  id uuid primary key default uuidv7(),
  workspace_id uuid,
  task text not null,
  prompt_version text not null,
  provider text not null,
  model text not null,
  tokens_in int,
  tokens_out int,
  latency_ms int,
  cached boolean not null default false,
  status text not null,                     -- ok, error, fallback
  error_code text,
  created_at timestamptz not null default now()
);
create index on llm_calls (created_at desc);

create table llm_cache (
  key text primary key,
  task text not null,
  response jsonb not null,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- ===================== global TED data =====================
create table ingest_sources (
  code text primary key,                    -- ted
  scope jsonb not null,                     -- cpv prefixes, countries
  last_success_published_at timestamptz,
  enabled boolean not null default true
);

create type run_status as enum ('pending','running','succeeded','partial','failed');
create table ingest_runs (
  id uuid primary key default uuidv7(),
  source_code text not null references ingest_sources(code),
  kind text not null,                       -- scheduled, backfill
  window_from timestamptz not null,
  window_to timestamptz not null,
  status run_status not null default 'pending',
  fetched int not null default 0,
  created_new int not null default 0,
  versioned int not null default 0,
  unchanged int not null default 0,
  failed int not null default 0,
  started_at timestamptz,
  finished_at timestamptz,
  error text
);

create table ingest_failures (
  id uuid primary key default uuidv7(),
  run_id uuid references ingest_runs(id) on delete set null,
  publication_number text,
  stage text not null,                      -- fetch, normalize, translate, embed, summarize, match
  error text not null,
  attempts int not null default 1,
  dead_lettered boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table buyers (
  id uuid primary key default uuidv7(),
  country char(2) not null,
  name text not null,
  normalized_name text not null,
  city text,
  unique (country, normalized_name)
);

create table tenders (
  id uuid primary key default uuidv7(),
  ted_publication_number text not null unique,
  buyer_id uuid references buyers(id),
  first_seen_at timestamptz not null default now()
);

create type pipeline_state as enum ('fetched','translated','embedded','summarized','matched','failed');
create table tender_versions (
  id uuid primary key default uuidv7(),
  tender_id uuid not null references tenders(id) on delete cascade,
  content_hash text not null,
  is_current boolean not null default true,
  raw jsonb not null,                       -- original API payload
  notice_type text,
  procedure_type text,
  original_language char(2),
  title_original text not null,
  description_original text,
  title_en text,
  description_en text,
  cpv_codes text[] not null default '{}',
  nuts_codes text[] not null default '{}',
  country char(2),
  estimated_value_cents bigint,
  currency char(3),
  published_at timestamptz not null,
  deadline_at timestamptz,
  lots jsonb not null default '[]',
  ted_url text not null,
  document_urls text[] not null default '{}',
  summary jsonb,                            -- validated AI summary
  requirements jsonb,                       -- extracted requirements
  pipeline_state pipeline_state not null default 'fetched',
  failed_stage text,
  archived_at timestamptz,
  search_tsv tsvector generated always as (
    to_tsvector('english', coalesce(title_en, title_original) || ' ' || coalesce(description_en, ''))
  ) stored,
  created_at timestamptz not null default now(),
  unique (tender_id, content_hash)
);
create unique index one_current_version on tender_versions (tender_id) where is_current;
create index on tender_versions (deadline_at) where is_current and archived_at is null;
create index on tender_versions using gin (search_tsv);
create index on tender_versions using gin (cpv_codes);
create index on tender_versions (published_at desc);

create table tender_chunks (
  id uuid primary key default uuidv7(),
  tender_version_id uuid not null references tender_versions(id) on delete cascade,
  ord int not null,
  section text not null,
  content text not null,
  char_start int not null,
  char_end int not null,
  embedding vector(384),
  unique (tender_version_id, ord)
);
create index on tender_chunks using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);

-- ===================== tenant data =====================
create table company_profiles (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  current_version_id uuid,
  created_at timestamptz not null default now()
);

create table profile_versions (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  profile_id uuid not null references company_profiles(id) on delete cascade,
  version int not null,
  source_file_id uuid references files(id),
  fields jsonb not null,                    -- services, sectors, technologies, certifications, clients, contract size
  preferences jsonb not null,               -- countries, languages, value range, cpv codes
  embedding vector(384),
  created_by text not null references users(id),
  created_at timestamptz not null default now(),
  unique (profile_id, version)
);

create type match_status as enum ('new','seen','saved','dismissed');
create table matches (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  profile_version_id uuid not null references profile_versions(id) on delete cascade,
  tender_version_id uuid not null references tender_versions(id) on delete cascade,
  feature_score numeric(5,2) not null,
  features jsonb not null,                  -- semantic, cpv, country, value, keyword
  judge jsonb,                              -- {relevant, confidence, reasons[{text, quote}]}
  final_score numeric(5,2) not null,
  weights_version text not null,
  status match_status not null default 'new',
  created_at timestamptz not null default now(),
  unique (profile_version_id, tender_version_id)
);
create index on matches (profile_version_id, final_score desc) where status <> 'dismissed';

create table match_feedback (
  match_id uuid not null references matches(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id),
  vote smallint not null check (vote in (-1, 1)),
  comment text,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

create type pipeline_stage as enum ('watching','qualifying','preparing','submitted','won','lost','no_bid');
create table pipeline_items (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  tender_id uuid not null references tenders(id),
  profile_id uuid references company_profiles(id) on delete set null,
  stage pipeline_stage not null default 'watching',
  position double precision not null default 0,   -- order inside a column
  assignee_id text references users(id),
  version int not null default 1,
  created_by text not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, tender_id)
);

create table pipeline_events (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  item_id uuid not null references pipeline_items(id) on delete cascade,
  actor_id text not null references users(id),
  kind text not null,                       -- created, stage_changed, assigned, note
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table comments (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  item_id uuid not null references pipeline_items(id) on delete cascade,
  author_id text not null references users(id),
  body text not null check (length(body) <= 5000),
  mentions text[] not null default '{}',
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create type bid_choice as enum ('bid','maybe','no_bid');
create table bid_decisions (
  item_id uuid primary key references pipeline_items(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  profile_version_id uuid references profile_versions(id),
  ai_recommendation jsonb,                  -- {choice, strengths, gaps, risks, effort}
  decision bid_choice,
  reason text,
  decided_by text references users(id),
  decided_at timestamptz
);

create table chat_threads (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id),
  tender_version_id uuid not null references tender_versions(id),
  created_at timestamptz not null default now()
);
create table chat_messages (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  thread_id uuid not null references chat_threads(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  citations jsonb not null default '[]',    -- [{n, chunk_id, quote}]
  refused boolean not null default false,
  llm_call_id uuid,
  created_at timestamptz not null default now()
);

create table alerts (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  profile_id uuid not null references company_profiles(id) on delete cascade,
  min_score int not null default 70,
  digest_local_time time not null default '08:00',
  timezone text not null default 'Europe/Berlin',
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table alert_deliveries (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  kind text not null,                       -- digest, deadline_7d, deadline_2d
  period_key text not null,                 -- 2026-12-01 or itemId:7d
  match_count int not null default 0,
  provider_message_id text,
  status text not null default 'pending',   -- pending, sent, skipped, failed
  created_at timestamptz not null default now(),
  unique (user_id, kind, period_key)
);

-- ===================== evaluation (global, admin only) =====================
create table eval_labels (
  id uuid primary key default uuidv7(),
  dataset_version text not null,            -- tl-match-v1
  tender_version_id uuid not null references tender_versions(id),
  profile_key text not null,                -- one of the 3 fixed eval profiles
  label text not null check (label in ('relevant','not_relevant','unsure')),
  reason text,
  labeler text not null,
  created_at timestamptz not null default now(),
  unique (dataset_version, tender_version_id, profile_key)
);

create table eval_runs (
  id uuid primary key default uuidv7(),
  dataset_version text not null,
  commit_sha text not null,
  mode text not null check (mode in ('replay','live')),
  config jsonb not null,                    -- prompt versions, models, weights version, threshold
  metrics jsonb,
  accepted_baseline boolean not null default false,
  status run_status not null default 'pending',
  started_at timestamptz,
  finished_at timestamptz
);
create table eval_results (
  run_id uuid not null references eval_runs(id) on delete cascade,
  item_key text not null,
  metric_group text not null,               -- match, summary, requirements, translation
  expected jsonb,
  actual jsonb,
  pass boolean,
  details jsonb,
  primary key (run_id, item_key, metric_group)
);

-- ===================== insights =====================
create materialized view insights_weekly as
select date_trunc('week', published_at) as week, country, left(c, 2) as cpv_division,
       count(*) as notices, sum(estimated_value_cents) as value_cents
from tender_versions tv, unnest(tv.cpv_codes) c
where is_current
group by 1, 2, 3;
create unique index on insights_weekly (week, country, cpv_division);

-- ===================== RLS =====================
do $$
declare t text;
begin
  foreach t in array array['memberships','invites','subscriptions','usage_counters','files','notifications',
    'company_profiles','profile_versions','matches','match_feedback','pipeline_items','pipeline_events',
    'comments','bid_decisions','chat_threads','chat_messages','alerts','alert_deliveries']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy tenant_isolation on %I
      using (workspace_id = app.current_workspace())
      with check (workspace_id = app.current_workspace())$p$, t);
  end loop;
end $$;

-- a user may list their own memberships across workspaces (workspace switcher)
create policy own_memberships on memberships for select using (user_id = app.current_user_id());

-- workspaces: the current one, or any the user belongs to (read only)
alter table workspaces enable row level security;
alter table workspaces force row level security;
create policy ws_current on workspaces using (id = app.current_workspace()) with check (id = app.current_workspace());
create policy ws_member_read on workspaces for select using (
  exists (select 1 from memberships m where m.workspace_id = workspaces.id and m.user_id = app.current_user_id()));
-- creating a workspace: the app generates the id, sets app.workspace_id to it, then inserts workspace + owner membership in one transaction.

-- invites are looked up by token before the user is a member: a narrow security definer function
create or replace function app.find_invite(p_token_hash text)
returns table (id uuid, workspace_id uuid, email citext, role member_role, expires_at timestamptz, accepted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select id, workspace_id, email, role, expires_at, accepted_at from invites where token_hash = p_token_hash $$;
revoke all on function app.find_invite(text) from public;
-- grant execute on function app.find_invite(text) to app_user;

-- grants
-- grant select on buyers, tenders, tender_versions, tender_chunks, plans, insights_weekly to app_user;
-- grant select, insert, update, delete on <tenant tables> to app_user;
-- grant insert, select on audit_events to app_user;
-- grant all on global tables to app_worker;  (worker sets app.workspace_id per job for tenant writes)
