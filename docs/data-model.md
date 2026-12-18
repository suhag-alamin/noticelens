# NoticeLens: data model

Reference SQL: `db/schema.sql`. The Prisma schema is derived from it, and vector columns use `Unsupported("vector(384)")` with raw SQL queries.
Better Auth creates its own tables (`user`, `session`, `account`, `verification`, `two_factor`). Our `users` table extends its `user` table with a 1:1 `users.id = user.id`.

Two kinds of tables:
- **Global** (public TED data): `buyers`, `tenders`, `tender_versions`, `tender_chunks`, ingestion tables. No RLS. The `app_user` role has `SELECT` only. The worker role writes them.
- **Tenant** (has `workspace_id`): RLS forced, policy on `app.workspace_id`.

```mermaid
erDiagram
  users ||--o{ memberships : has
  workspaces ||--o{ memberships : has
  workspaces ||--o{ invites : has
  workspaces ||--|| subscriptions : has
  plans ||--o{ subscriptions : defines
  workspaces ||--o{ usage_counters : tracks
  workspaces ||--o{ company_profiles : owns
  company_profiles ||--o{ profile_versions : versions
  buyers ||--o{ tenders : publishes
  tenders ||--o{ tender_versions : versions
  tender_versions ||--o{ tender_chunks : chunked
  profile_versions ||--o{ matches : scored
  tender_versions ||--o{ matches : scored
  matches ||--o{ match_feedback : rated
  workspaces ||--o{ pipeline_items : tracks
  tenders ||--o{ pipeline_items : saved_as
  pipeline_items ||--o{ pipeline_events : history
  pipeline_items ||--o{ comments : discussed
  pipeline_items ||--o| bid_decisions : decided
  workspaces ||--o{ chat_threads : has
  tender_versions ||--o{ chat_threads : about
  chat_threads ||--o{ chat_messages : contains
  workspaces ||--o{ alerts : configures
  users ||--o{ alert_deliveries : receives
  users ||--o{ notifications : receives
  workspaces ||--o{ audit_events : logs
  ingest_sources ||--o{ ingest_runs : runs
  ingest_runs ||--o{ ingest_failures : records
  eval_runs ||--o{ eval_results : produces
  eval_labels }o--|| tender_versions : labels
```

## Key tables
| Table | Purpose | Key constraints |
|---|---|---|
| `workspaces` | tenant | `slug` unique |
| `memberships` | user in workspace with role | unique (workspace_id, user_id) |
| `invites` | pending invites | token_hash unique, expires_at |
| `plans`, `subscriptions`, `usage_counters`, `stripe_events` | billing | see platform billing doc |
| `buyers` | contracting authority | unique (country, normalized_name) |
| `tenders` | one per TED publication number | `ted_publication_number` unique |
| `tender_versions` | each distinct content of a notice | unique (tender_id, content_hash). `pipeline_state` enum. English fields nullable until translated. `search_tsv` generated column. |
| `tender_chunks` | RAG and matching units | `embedding vector(384)` with HNSW index (cosine). section, char_start, char_end. |
| `company_profiles` | per workspace | name, active |
| `profile_versions` | immutable snapshot | structured fields jsonb, embedding vector(384), preferences jsonb |
| `matches` | score per profile version x tender version | unique (profile_version_id, tender_version_id). feature_score, judge jsonb, final_score, weights_version, status (new, seen, saved, dismissed) |
| `pipeline_items` | tender in a workspace pipeline | unique (workspace_id, tender_id), stage enum, assignee_id, `version` int for optimistic locking |
| `pipeline_events` | stage changes and activity | append only |
| `tender_ai_results` | cached checklist and bid assist per workspace | PK (workspace_id, kind, profile_version_id, tender_version_id, prompt_version), result jsonb, requested_by. Append only for the worker (select and insert), read only for the API. |
| `bid_decisions` | AI recommendation + human decision | ai_recommendation jsonb, decision enum, reason, decided_by |
| `chat_threads`, `chat_messages` | Ask this tender | messages store citations jsonb |
| `alerts` | saved alert config | profile_id, min_score, channel, local_time, timezone |
| `alert_deliveries` | exactly-once delivery | unique (user_id, kind, period_key) |
| `notifications` | in-app | read_at. `app_user` sees only its own rows (ADR-048) |
| `outbox` | reliable job enqueue | status (`pending`, `sent`, `dead`), available_at, attempts. Relay uses SKIP LOCKED and gives up after 10 attempts. |
| `llm_calls`, `llm_cache` | AI usage and cache | cache key unique. `llm_cache.workspace_id` is null for shared (tenant independent) entries and set, with `on delete cascade`, for entries built from tenant text. Tenant entries always carry an expiry (check constraint). RLS forces a workspace context for tenant entries; expired rows are purged by `app.purge_llm_cache(batch)`. |
| `files` | uploads | storage_key, mime, size, sha256 |
| `audit_events` | append only | trigger blocks update/delete |
| `ingest_sources`, `ingest_runs`, `ingest_failures` | ingestion ops | |
| `eval_labels` | human labels | unique (dataset_version, tender_version_id, profile_key) |
| `eval_runs`, `eval_results` | eval history | |

## Indexes
- `tender_chunks using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64)`.
- `tender_versions (deadline_at) where is_current` partial index for the open-tender filter.
- `tender_versions using gin (search_tsv)` for keyword search.
- `tender_versions using gin (cpv_codes)` (text array).
- `matches (profile_version_id, final_score desc) where status <> 'dismissed'` for the feed.
- `outbox (available_at) where status = 'pending'`.
- `ingest_failures (publication_number, stage) unique where resolved_at is null and publication_number is not null`: one open failure per notice and stage.
- `ingest_failures (id desc) where resolved_at is null` for the admin list and health counts.

## Retention
- Archived notices (FR-ING-07): chunks deleted, `tender_versions.archived_at` set.
- `llm_calls`: 90 days. `audit_events`: 1 year. Application logs: 30 days.

## Tenancy enforcement (defense in depth)
1. API layer: a `WorkspaceGuard` resolves `:workspaceId` from the route, checks membership and role, and puts `workspaceId` in request context (AsyncLocalStorage).
2. Database layer: Postgres row-level security on every tenant table.
   - The app connects as role `app_user`, which is not the table owner and has no `BYPASSRLS`.
   - Each request runs in a transaction that starts with `select set_config('app.workspace_id', $1, true)` and `set_config('app.user_id', $2, true)`.
   - Policy on every tenant table: `using (workspace_id = current_setting('app.workspace_id', true)::uuid)` with the same `with check`.
   - `alter table ... force row level security` on every tenant table.
   - Workers set the same settings per job from the job payload.
   - Migrations run as a separate `app_migrator` role.
   - Roles are created by `infra/db/roles.sql` (compose init script and test setup share it). `app_migrator` owns every table and runs `prisma migrate deploy`. `app_user` and `app_worker` own nothing, cannot create objects, and have `NOBYPASSRLS`.
   - Cross-tenant exceptions, all explicit in SQL (ADR-019, ADR-020):
     - A user can read their own `memberships` rows in every workspace (workspace switcher) and the `workspaces` they belong to.
     - Invites are looked up by token through the security definer function `app.find_invite()`. It sets the transaction-local `app.invite_token_hash`, which the `invite_by_token` select policy compares against. No role needs `BYPASSRLS`.
     - `app_worker` has `select ... using (true)` policies on `workspaces, memberships, subscriptions, company_profiles, profile_versions, alerts`. Every worker write still needs `app.workspace_id`. For billing it can update `stripe_events` and insert or update `subscriptions`.
     - `llm_calls` rows without a workspace belong to `app_worker`. A platform admin (`users.is_platform_admin`) reads `audit_events` and `llm_calls` across workspaces.
   - Creating a workspace: the app generates the id, sets `app.workspace_id` to it, and inserts the workspace and owner membership in one transaction.
   - Roles (ADR-022): restrictive policies on `app_user` use `app.has_role()`. Viewers are read only, workspace updates need owner or admin, deletes the owner, membership and invite changes owner or admin, and only owners create owners. A blocked update or delete affects zero rows, a blocked insert raises. Accepting an invite needs `app.find_invite()` in the same transaction.
   - Composite foreign keys `(workspace_id, parent_id)` keep every reference inside one workspace (ADR-021).
   - `audit_events` rows without a workspace cannot satisfy the select policy, so write them without `RETURNING` (use `createMany` or raw SQL, not `create`).
   - Grants are explicit (`db/schema.sql`, last section). `app_user` reads the global TED, ingestion and evaluation tables and writes none of them. On `users` it can insert and update profile columns only. `app_worker` writes the global tables. Both have `INSERT` and `SELECT` only on `audit_events`, and `app_user` the same on `pipeline_events`. New migrations carry their own grants; there are no default privileges.
   - Platform admin queries still pass a workspace id to `withWorkspace`; any existing workspace works.
3. Tests: an RLS test suite creates two workspaces and asserts that every repository method run as workspace A returns zero rows of workspace B. It also asserts that a raw query without `set_config` returns zero rows (fail closed).

Prisma note: tenant queries go through `createTenantClient(url).withWorkspace(ctx, fn)` in `packages/db/src/tenant.ts`, which opens an interactive transaction and runs `set_config` first. The raw Prisma client is not exported, and an ESLint `no-restricted-imports` rule blocks `@prisma/*` outside `packages/db`. Do not rely on middleware alone. This is the most security-critical code in the system.

## Audit log
Table `audit_events`: who, which workspace, what action, target type and id, IP, user agent, metadata jsonb, created_at. It is append only: the app role has `INSERT` and `SELECT` (inside its workspace) only, and an `UPDATE`/`DELETE` trigger raises an exception.
Logged actions: login success and failure, 2FA on and off, password change, member invite, role change and removal, billing changes, API key create and revoke, data export, account delete, admin actions.
