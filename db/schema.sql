-- NoticeLens reference schema (PostgreSQL 18 + pgvector 0.8)
-- Source of truth for structure and RLS. Prisma schema is derived from this.
-- Better Auth tables (user, session, account, verification, two_factor) are defined at the end of this file.

create extension if not exists vector;
create extension if not exists citext;

-- Roles and extensions are created by infra/db/init/roles.sql (app_migrator owns tables,
-- app_user serves the api, app_worker serves the worker). None of them has BYPASSRLS.
-- Migrations in packages/db/prisma/migrations are derived from this file.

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
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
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
create unique index notifications_match_high_unique on notifications (user_id, (payload ->> 'matchId'))
  where kind = 'match_high';

create table outbox (
  id bigint generated always as identity primary key,
  queue text not null,
  job_name text not null,
  job_key text not null unique,             -- deterministic, dedups enqueues
  payload jsonb not null,
  status text not null default 'pending',   -- pending, sent, dead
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
  workspace_id uuid references workspaces(id) on delete cascade,  -- null: shared across tenants
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index on llm_cache (workspace_id) where workspace_id is not null;
alter table llm_cache add constraint llm_cache_tenant_expiry check (workspace_id is null or expires_at is not null);
create index on llm_cache (expires_at) where expires_at is not null;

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
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create table profile_versions (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  profile_id uuid not null,
  version int not null,
  source_file_id uuid,
  fields jsonb not null,                    -- services, sectors, technologies, certifications, clients, contract size
  preferences jsonb not null,               -- countries, languages, value range, cpv codes
  embedding vector(384),
  created_by text not null references users(id),
  created_at timestamptz not null default now(),
  unique (profile_id, version),
  unique (workspace_id, id),
  foreign key (workspace_id, profile_id) references company_profiles (workspace_id, id) on delete cascade,
  foreign key (workspace_id, source_file_id) references files (workspace_id, id)
);

create type match_status as enum ('new','seen','saved','dismissed');
create table matches (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  profile_version_id uuid not null,
  tender_version_id uuid not null references tender_versions(id) on delete cascade,
  feature_score numeric(5,2) not null,
  features jsonb not null,                  -- semantic, cpv, country, value, keyword
  judge jsonb,                              -- {relevant, confidence, reasons[{text, quote}]}
  final_score numeric(5,2) not null,
  weights_version text not null,
  status match_status not null default 'new',
  created_at timestamptz not null default now(),
  unique (profile_version_id, tender_version_id),
  unique (workspace_id, id),
  foreign key (workspace_id, profile_version_id) references profile_versions (workspace_id, id) on delete cascade
);
create index on matches (profile_version_id, final_score desc) where status <> 'dismissed';

create table match_feedback (
  match_id uuid not null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id),
  vote smallint not null check (vote in (-1, 1)),
  comment text,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id),
  foreign key (workspace_id, match_id) references matches (workspace_id, id) on delete cascade
);

create type pipeline_stage as enum ('watching','qualifying','preparing','submitted','won','lost','no_bid');
create table pipeline_items (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  tender_id uuid not null references tenders(id),
  profile_id uuid,
  stage pipeline_stage not null default 'watching',
  position double precision not null default 0,   -- order inside a column
  assignee_id text references users(id),
  version int not null default 1,
  created_by text not null references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, tender_id),
  unique (workspace_id, id),
  foreign key (workspace_id, profile_id) references company_profiles (workspace_id, id) on delete set null (profile_id)
);

create table pipeline_events (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  item_id uuid not null,
  actor_id text not null references users(id),
  kind text not null,                       -- created, stage_changed, assigned, note
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (workspace_id, item_id) references pipeline_items (workspace_id, id) on delete cascade
);

create table comments (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  item_id uuid not null,
  author_id text not null references users(id),
  body text not null check (length(body) <= 5000),
  mentions text[] not null default '{}',
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  foreign key (workspace_id, item_id) references pipeline_items (workspace_id, id) on delete cascade
);

create type bid_choice as enum ('bid','maybe','no_bid');
create table bid_decisions (
  item_id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  profile_version_id uuid,
  ai_recommendation jsonb,                  -- {choice, strengths, gaps, risks, effort}
  decision bid_choice,
  reason text,
  decided_by text references users(id),
  decided_at timestamptz,
  unique (workspace_id, item_id),
  foreign key (workspace_id, item_id) references pipeline_items (workspace_id, id) on delete cascade,
  foreign key (workspace_id, profile_version_id) references profile_versions (workspace_id, id)
);

create table tender_ai_results (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('checklist', 'bid_assist')),
  profile_version_id uuid not null,
  tender_version_id uuid not null references tender_versions(id) on delete cascade,
  prompt_version text not null,
  result jsonb not null,
  requested_by text references users(id),
  created_at timestamptz not null default now(),
  primary key (workspace_id, kind, profile_version_id, tender_version_id, prompt_version),
  foreign key (workspace_id, profile_version_id) references profile_versions (workspace_id, id) on delete cascade
);

create table chat_threads (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id),
  tender_version_id uuid not null references tender_versions(id),
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create table chat_messages (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  thread_id uuid not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  citations jsonb not null default '[]',    -- [{n, chunk_id, quote}]
  refused boolean not null default false,
  llm_call_id uuid,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, thread_id) references chat_threads (workspace_id, id) on delete cascade
);

create table alerts (
  id uuid primary key default uuidv7(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  profile_id uuid not null,
  min_score int not null default 70,
  digest_local_time time not null default '08:00',
  timezone text not null default 'Europe/Berlin',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, profile_id) references company_profiles (workspace_id, id) on delete cascade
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

-- ===================== indexes =====================
create index on memberships (user_id);
create index on invites (workspace_id);
create index on files (workspace_id);
create index on notifications (workspace_id);
create index notifications_user_id_idx on notifications (workspace_id, user_id, id desc);
create index notifications_unread_idx on notifications (workspace_id, user_id) where read_at is null;
create index on company_profiles (workspace_id);
create index on profile_versions (workspace_id);
create index on matches (workspace_id);
create index on matches (tender_version_id);
create index on match_feedback (workspace_id);
create index on pipeline_items (profile_id);
create index pipeline_items_column_idx on pipeline_items (workspace_id, stage, position, id);
create index pipeline_items_assignee_idx on pipeline_items (workspace_id, assignee_id) where assignee_id is not null;
create index on pipeline_events (workspace_id, item_id);
create index pipeline_events_item_idx on pipeline_events (workspace_id, item_id, id desc);
create index on comments (workspace_id, item_id);
create index comments_item_idx on comments (workspace_id, item_id, id desc);
create index on bid_decisions (workspace_id);
create index on tender_ai_results (tender_version_id);
create index on chat_threads (workspace_id);
create index on chat_threads (tender_version_id);
create index on chat_messages (workspace_id, thread_id);
create index on alerts (workspace_id);
create index on alerts (profile_id);
create index on alert_deliveries (workspace_id);
create index on audit_events (workspace_id, created_at desc);
create index on llm_calls (workspace_id, created_at desc);
create index on tenders (buyer_id);
create index on ingest_failures (run_id);
create unique index ingest_failures_open_unique on ingest_failures (publication_number, stage)
  where resolved_at is null and publication_number is not null;
create index ingest_failures_open_idx on ingest_failures (id desc) where resolved_at is null;

-- ===================== RLS =====================
do $$
declare t text;
begin
  foreach t in array array['memberships','invites','subscriptions','usage_counters','files','notifications',
    'company_profiles','profile_versions','matches','match_feedback','pipeline_items','pipeline_events',
    'comments','bid_decisions','tender_ai_results','chat_threads','chat_messages','alerts','alert_deliveries']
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

-- the role of the current user in the current workspace, read through the caller's own select access
create or replace function app.current_member_role() returns member_role
language sql stable as $$
  select role from memberships where workspace_id = app.current_workspace() and user_id = app.current_user_id() $$;

create or replace function app.has_role(variadic roles member_role[]) returns boolean
language sql stable as $$ select coalesce(app.current_member_role() = any(roles), false) $$;

-- workspaces: the current one, or any the user belongs to (read only)
alter table workspaces enable row level security;
alter table workspaces force row level security;
create policy ws_current_select on workspaces for select using (id = app.current_workspace());
create policy ws_current_insert on workspaces for insert with check (id = app.current_workspace());
create policy ws_current_update on workspaces for update
  using (id = app.current_workspace() and app.has_role('owner', 'admin'))
  with check (id = app.current_workspace());
create policy ws_current_delete on workspaces for delete
  using (id = app.current_workspace() and app.has_role('owner'));
create policy ws_member_read on workspaces for select using (
  exists (select 1 from memberships m where m.workspace_id = workspaces.id and m.user_id = app.current_user_id()));
-- creating a workspace: the app generates the id, sets app.workspace_id to it, then inserts workspace + owner membership in one transaction.

-- audit_events: append only. Rows without a workspace (failed logins, platform events) can be written but not read by the app roles.
alter table audit_events enable row level security;
alter table audit_events force row level security;
create policy audit_select on audit_events for select using (workspace_id = app.current_workspace());
create policy audit_insert on audit_events for insert
  with check (workspace_id is null or workspace_id = app.current_workspace());

-- llm_calls: written by the worker. Tenant rows need the workspace context, global rows (null workspace) are worker only.
alter table llm_calls enable row level security;
alter table llm_calls force row level security;
create policy llm_calls_tenant on llm_calls
  using (workspace_id = app.current_workspace()) with check (workspace_id = app.current_workspace());
create policy llm_calls_global_worker on llm_calls for all to app_worker
  using (workspace_id is null) with check (workspace_id is null);

-- llm_cache: shared entries (null workspace) are worker only, entries built from tenant text need the workspace
-- context. Expired entries are purged by app.purge_llm_cache (definer, owner policies above), so the worker
-- never reads tenant rows without a context.
alter table llm_cache enable row level security;
alter table llm_cache force row level security;
create policy llm_cache_tenant on llm_cache
  using (workspace_id = app.current_workspace()) with check (workspace_id = app.current_workspace());
create policy llm_cache_shared_worker on llm_cache for all to app_worker
  using (workspace_id is null) with check (workspace_id is null);
create policy llm_cache_expired_select on llm_cache for select to app_migrator
  using (expires_at is not null and expires_at <= now());
create policy llm_cache_expired_purge on llm_cache for delete to app_migrator
  using (expires_at is not null and expires_at <= now());

-- the worker fans out across workspaces (matching, digests): read only, writes still need the workspace context
do $$
declare t text;
begin
  foreach t in array array['workspaces','memberships','subscriptions','company_profiles','profile_versions','alerts']
  loop
    execute format('create policy worker_read on %I for select to app_worker using (true)', t);
  end loop;
end $$;

-- the database enforces the role matrix too, so an API bug cannot turn a viewer into a writer.
-- Restrictive policies apply on top of tenant_isolation and only to app_user, the worker is not a person.
do $$
declare t text;
begin
  foreach t in array array['files','company_profiles','profile_versions','matches','match_feedback',
    'pipeline_items','pipeline_events','comments','bid_decisions','chat_threads','chat_messages','alerts',
    'alert_deliveries']
  loop
    execute format($p$create policy writers_insert on %I as restrictive for insert to app_user
      with check (app.has_role('owner', 'admin', 'member'))$p$, t);
    execute format($p$create policy writers_update on %I as restrictive for update to app_user
      using (app.has_role('owner', 'admin', 'member'))$p$, t);
    execute format($p$create policy writers_delete on %I as restrictive for delete to app_user
      using (app.has_role('owner', 'admin', 'member'))$p$, t);
  end loop;
end $$;

-- a person reads and changes only their own notifications. Inserts stay open because teammates
-- notify each other, so an insert for someone else must not use RETURNING (it would fail the select policy).
create policy notifications_own_select on notifications as restrictive for select to app_user
  using (user_id = app.current_user_id());
create policy notifications_own_update on notifications as restrictive for update to app_user
  using (user_id = app.current_user_id());
create policy notifications_own_delete on notifications as restrictive for delete to app_user
  using (user_id = app.current_user_id());

-- membership changes: owner and admin only, owners are made by owners.
-- A workspace without members can take its first owner, and an invited user can accept a valid invite.
create policy members_insert on memberships as restrictive for insert to app_user
  with check (
    (app.has_role('owner', 'admin') and (role <> 'owner' or app.has_role('owner')))
    or (user_id = app.current_user_id() and role = 'owner'
        and not exists (select 1 from memberships m where m.workspace_id = memberships.workspace_id))
    or (user_id = app.current_user_id() and exists (
        select 1 from invites i
        where i.workspace_id = memberships.workspace_id and i.role = memberships.role
          and i.token_hash = current_setting('app.invite_token_hash', true)
          and i.accepted_at is null and i.expires_at > now())));
create policy members_update on memberships as restrictive for update to app_user
  using (app.has_role('owner', 'admin'))
  with check (role <> 'owner' or app.has_role('owner'));
create policy members_delete on memberships as restrictive for delete to app_user
  using (app.has_role('owner', 'admin') or user_id = app.current_user_id());

create policy invites_insert on invites as restrictive for insert to app_user
  with check (app.has_role('owner', 'admin') and (role <> 'owner' or app.has_role('owner')));
create policy invites_update on invites as restrictive for update to app_user
  using (app.has_role('owner', 'admin') or token_hash = current_setting('app.invite_token_hash', true));
create policy invites_delete on invites as restrictive for delete to app_user
  using (app.has_role('owner', 'admin'));

-- platform admins read audit events and llm calls across workspaces. The flag is not writable by app_user.
create policy audit_admin_read on audit_events for select to app_user
  using (exists (select 1 from users u where u.id = app.current_user_id() and u.is_platform_admin));
create policy llm_calls_admin_read on llm_calls for select to app_user
  using (exists (select 1 from users u where u.id = app.current_user_id() and u.is_platform_admin));

-- invites are looked up by token before the user is a member. The function sets a transaction-local
-- token hash that the invite_by_token policy compares against, so no role needs BYPASSRLS.
create policy invite_by_token on invites for select
  using (token_hash = current_setting('app.invite_token_hash', true));

create or replace function app.find_invite(p_token_hash text)
returns table (id uuid, workspace_id uuid, email citext, role member_role, expires_at timestamptz, accepted_at timestamptz)
language plpgsql volatile security definer set search_path = pg_catalog, public as $$
begin
  perform set_config('app.invite_token_hash', p_token_hash, true);
  return query
    select i.id, i.workspace_id, i.email, i.role, i.expires_at, i.accepted_at
    from invites i where i.token_hash = p_token_hash;
end $$;

-- the materialized view is owned by app_migrator, so refreshing goes through a definer function
create or replace function app.refresh_insights() returns void
language sql security definer set search_path = pg_catalog, public as $$ refresh materialized view concurrently insights_weekly $$;

create or replace function app.purge_llm_cache(batch int) returns int
language sql security definer set search_path = pg_catalog, public as $$
  with gone as (
    delete from llm_cache where key in (
      select key from llm_cache where expires_at is not null and expires_at <= now() limit greatest(batch, 0))
    returning 1)
  select count(*)::int from gone $$;

-- ===================== grants =====================
revoke all on function app.find_invite(text) from public;
revoke all on function app.refresh_insights() from public;
revoke all on function app.purge_llm_cache(int) from public;
revoke create on schema public from public;

grant usage on schema public to app_user, app_worker;
grant usage on schema app to app_user, app_worker;
grant execute on function app.current_workspace(), app.current_user_id(), app.current_member_role(),
  app.has_role(member_role[]) to app_user, app_worker;
grant execute on function app.find_invite(text) to app_user;
grant execute on function app.refresh_insights() to app_worker;
grant execute on function app.purge_llm_cache(int) to app_worker;

-- app_user: read global data, full access to tenant tables (RLS filters rows)
grant select on buyers, tenders, tender_versions, tender_chunks, plans, insights_weekly to app_user;
grant select, insert, update, delete on workspaces, memberships, invites, subscriptions, usage_counters, files,
  notifications, company_profiles, profile_versions, matches, match_feedback, pipeline_items, comments,
  bid_decisions, chat_threads, chat_messages, alerts, alert_deliveries to app_user;
grant select on tender_ai_results to app_user;
grant select, insert on pipeline_events, audit_events to app_user;
grant select on users to app_user;
grant insert (id, email, name, avatar_url, timezone) on users to app_user;
grant update (name, avatar_url, timezone, deleted_at) on users to app_user;
grant select, insert, update on stripe_events to app_user;
grant select on llm_calls, ingest_sources, ingest_runs, ingest_failures, eval_labels, eval_runs, eval_results to app_user;
grant insert on outbox to app_user;

-- app_worker: owns the global data pipeline, tenant writes need the workspace context
grant select, insert, update, delete on buyers, tenders, tender_versions, tender_chunks, ingest_sources,
  ingest_runs, ingest_failures, eval_labels, eval_runs, eval_results, llm_cache, outbox to app_worker;
grant select on plans, users, workspaces, memberships, subscriptions, company_profiles, profile_versions, alerts,
  files, pipeline_items to app_worker;
grant update (embedding) on profile_versions to app_worker;
grant select, insert, update on matches, notifications, alert_deliveries, usage_counters, bid_decisions to app_worker;
grant select, insert on tender_ai_results to app_worker;
grant select, insert on llm_calls, audit_events to app_worker;
grant select, update on stripe_events to app_worker;
grant insert, update on subscriptions to app_worker;

-- ===================== authentication (Better Auth) =====================
create table "user" (
  id text primary key,
  name text not null,
  email citext not null unique,
  email_verified boolean not null default false,
  image text,
  two_factor_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table session (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  ip_address text,
  user_agent text,
  two_factor_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index session_user_id_idx on session(user_id);

create table account (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  account_id text not null,
  provider_id text not null,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, account_id)
);
create index account_user_id_idx on account(user_id);

create table verification (
  id text primary key,
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index verification_identifier_idx on verification(identifier);

create table two_factor (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  secret text not null,
  backup_codes text not null,
  verified boolean not null default true,
  failed_verification_count integer not null default 0,
  locked_until timestamptz
);
create index two_factor_user_id_idx on two_factor(user_id);
create index two_factor_secret_idx on two_factor(secret);

-- auth tables are served only to the api role; the worker never reads them
grant select, insert, update, delete on "user", session, account, verification, two_factor to app_user;
