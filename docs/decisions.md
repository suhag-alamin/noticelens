# NoticeLens: decisions

Architecture decision records. Each one has the context, the decision, what I considered instead, and the consequences. A decision that changes gets a new record that supersedes the old one.

Status: Accepted, 27 Nov 2026, unless noted.

### ADR-001: Monorepo with pnpm and Turborepo
- **Context:** Web, API and worker share types, validation schemas and the LLM gateway.
- **Decision:** One repo with `apps/` (web, api, worker) and `packages/` (db, shared, llm, embeddings, email, config). Turborepo caches builds and tests.
- **Alternatives:** Separate repos (shared code drifts); Nx (more features than I need).
- **Consequences:** One PR changes the API and the UI together. CI must be cached to stay fast.

### ADR-002: NestJS on Fastify for the API and worker
- **Context:** I need a long-running worker with queues and scheduled jobs, plus an API with guards, DI and OpenAPI.
- **Decision:** NestJS 12 with the Fastify adapter for the API, and a NestJS standalone context for the worker, so modules are shared.
- **Alternatives:** Next.js route handlers only (no good home for long jobs); Express by hand (more glue code).
- **Consequences:** Two runtimes to deploy, but clear boundaries. The web app never talks to the database.

### ADR-003: PostgreSQL 18 with pgvector, no separate vector database
- **Context:** Vectors, relational data, tenancy and full-text search all serve the same queries (filter by country and deadline, then rank by similarity).
- **Decision:** PostgreSQL 18 + pgvector (HNSW), tsvector for keywords.
- **Alternatives:** PostgreSQL 19 (released Nov 2026, too new for this build); Qdrant or Pinecone (another system to secure, and filters across two stores).
- **Consequences:** One backup, one access-control model (RLS covers vectors too). Re-evaluate past a few million chunks.

### ADR-004: Prisma 7, raw SQL for vector queries
- **Context:** Typed queries and migrations, but Prisma has no native vector type.
- **Decision:** Prisma 7 for most data access. Vector columns are `Unsupported("vector(384)")`, and vector queries use parameterized `Prisma.sql`.
- **Alternatives:** Drizzle (good vector support, less familiar to me); Prisma 8 (release candidate at planning time).
- **Consequences:** A small raw-SQL module with its own tests. Move to Prisma 8 once it is GA.

### ADR-005: Shared schema with row-level security
- **Context:** Company profiles and pipelines are confidential per workspace. A single missing `where workspace_id = ...` must not leak data.
- **Decision:** One schema, `workspace_id` on every tenant table, forced RLS, a non-owner app role, and `set_config('app.workspace_id')` per transaction. The app also checks membership in a guard.
- **Alternatives:** Schema per tenant (migrations multiply); app-level filtering only (one bug leaks data).
- **Consequences:** Every query runs in a transaction with context set. An RLS test suite runs on every PR and fails if a new tenant table has no policy.

### ADR-006: Better Auth for identity
- **Context:** I need email and password, Google, verification, TOTP 2FA and server-side sessions.
- **Decision:** Better Auth inside the API, sessions in Postgres, HttpOnly cookies.
- **Alternatives:** Auth.js (tied to Next.js, and my auth lives in the API); writing auth by hand (more risk, no benefit).
- **Consequences:** Its tables live next to mine. Lockout, rate limits and audit events are added on top.

### ADR-007: Gemini primary, Groq fallback, lazy summarization
- **Context:** The project runs on free LLM tiers. Daily limits are the main constraint.
- **Decision:** All calls go through one gateway with token buckets set below the free limits, failover from Gemini to Groq, caching by content hash, and record/replay for tests. Summaries are generated only for notices that someone opens or saves, or that score at least 40 for any profile.
- **Alternatives:** One provider (no failover); summarizing every notice (exceeds free daily limits).
- **Consequences:** Some notices show "summary pending" for a few minutes. The free-tier limits table below is re-checked before each release.

| Provider | Model | RPM | TPM | RPD | Checked |
|---|---|---|---|---|---|
| Gemini | set `LLM_PRIMARY_MODEL` (flash class) | 10 | 250,000 | 250 | 2026-12-03, ceiling |
| Groq | set `LLM_FALLBACK_MODEL` (llama 3.3 70b class) | 30 | 6,000 | 1,000 | 2026-12-03, ceiling |

The figures are conservative ceilings, not confirmed limits: the lowest values found in third party sources (Gemini 250 requests per day against 500 reported elsewhere; Groq 6,000 tokens per minute against 12,000). The gateway uses 80% of them and a single workspace at most 25% of that, so the real limit cannot be exceeded. Raise them through the `LLM_*` variables once confirmed in the consoles. Checked 2026-12-03: neither provider publishes free-tier figures in its public docs. Gemini shows active limits per project in AI Studio (the rate limits page says limits are per project and RPD resets at midnight Pacific). The Groq rate limits page lists Developer plan values only and points to the console limits page for exact numbers. Read the exact values from both consoles when available. The gateway takes the limits as required config and applies 80%.

### ADR-008: Local multilingual embeddings
- **Context:** Notices arrive in 24 languages. Hosted embedding APIs have daily limits.
- **Decision:** `multilingual-e5-small` (384 dims, MIT license) running in the worker on CPU.
- **Alternatives:** `gemini-embedding-001` (better quality, quota-bound, needs re-embedding to switch).
- **Consequences:** No quota and deterministic tests. Revisit after the first evaluation run if recall is low.

### ADR-009: Hybrid retrieval with reciprocal rank fusion, no reranker
- **Context:** Pure vector search misses exact terms (CPV codes, product names). Pure keyword search misses translated meaning.
- **Decision:** Vector and keyword candidates fused with RRF (k = 60). No reranker in v1.
- **Alternatives:** A cross-encoder reranker (CPU cost) or an LLM reranker (quota cost).
- **Consequences:** Simple and fast. The eval ablation shows whether a reranker is worth adding.

### ADR-010: Match score blends features and an LLM judge
- **Context:** Feature scores are cheap and explainable. An LLM catches nuance but costs quota and can be manipulated by notice text.
- **Decision:** `final = 0.6 x feature + 0.4 x judge`, with the judge only for the top 30 candidates per profile per day. Judge reasons must quote the notice, and quotes are verified in code.
- **Alternatives:** LLM-only scoring (expensive, injectable); features only (misses nuance).
- **Consequences:** The UI shows whether a match was AI-checked. The ablation measures the judge's value.

### ADR-011: BullMQ with a transactional outbox
- **Context:** Ingestion is multi-step. A crash between a database commit and an enqueue would leave a notice stuck.
- **Decision:** Handlers write results and an outbox row in one transaction. A relay moves outbox rows to BullMQ using a deterministic job key.
- **Alternatives:** pg-boss (simpler, fewer queue features); plain BullMQ (lost-enqueue risk).
- **Consequences:** One extra table and loop. A chaos test kills the worker between commit and enqueue. The relay landed with step 09 (see ADR-032 and ADR-034).

### ADR-012: Hourly ingestion window with overlap and content-hash versioning
- **Context:** TED publishes late and issues corrigenda. Re-runs must be safe.
- **Decision:** Each run covers `[watermark - 2 days, now]`. Notices upsert by publication number, a new content hash creates a version, and an advisory lock allows only one run at a time.
- **Alternatives:** An exact window (misses late notices); replacing rows in place (loses history).
- **Consequences:** Some repeated reads, which idempotency makes harmless.

### ADR-013: Server-sent events for chat and notifications
- **Context:** The streams are one-directional (tokens, notifications).
- **Decision:** SSE through nginx with buffering off. Redis pub/sub lets either API instance push notifications.
- **Alternatives:** WebSockets (bidirectional, not needed, harder through proxies).
- **Consequences:** Simple clients and reconnects, plus a heartbeat every 15 s.

### ADR-014: Two API instances behind nginx on one VPS
- **Context:** I want to prove the API is stateless and support rolling deploys on a small budget.
- **Decision:** nginx `least_conn` across two API containers on one VPS.
- **Alternatives:** One instance (no rolling deploys); Kubernetes (cost and complexity beyond this project).
- **Consequences:** Zero-downtime deploys and a 1 vs 2 instance load test. Not high availability: the VPS is a single point of failure, and the README says so.

### ADR-015: Stripe test mode, Checkout and Customer Portal
- **Context:** Billing should behave like production without charging anyone.
- **Decision:** Stripe test mode only. Webhooks are verified, stored by event id for deduplication, and processed by the worker, which fetches the current subscription so event order does not matter.
- **Consequences:** Real billing flows with test cards, marked as demo on the pricing page.

### ADR-016: Evaluation on real notices, labeled by hand
- **Context:** Matching quality has to be shown, not claimed.
- **Decision:** 200 real TED notices x 3 fictional company profiles = 600 labels, written by me against a rubric. Replay mode runs in CI, live mode nightly.
- **Alternatives:** Synthetic data (inflates scores); LLM-generated labels (grades itself).
- **Consequences:** About 3 hours of labeling. One labeler, so no inter-annotator agreement; the quality page states that.

### ADR-017: Oracle Cloud Always Free (ARM) in an EU region
- **Context:** This is a portfolio project with low traffic (hundreds of visits a month) and a budget close to zero, but it must run the full stack: Postgres, Redis, two API instances, a worker and a local embedding model, which needs about 4 GB of memory regardless of traffic.
- **Decision:** One Oracle Cloud Always Free Ampere A1 VM (2 OCPU / 12 GB, ARM64) in an EU region. Images are built for arm64 and amd64.
- **Alternatives:** Hetzner (about EUR 5 to 10 a month); a cheap yearly KVM VPS (about $30 a year for 3.5 GB, kept as the fallback); serverless free tiers like Vercel, Render, Neon and Upstash (free, but no always-on worker, cold starts, and no nginx or self-managed Postgres).
- **Consequences:** $0 hosting. Risks: Oracle can reclaim idle Always Free VMs and free ARM capacity is sometimes unavailable, so provisioning is scripted, backups go off the VM nightly, and the restore drill is timed. Multi-arch builds add a few minutes to CI.

### ADR-018: Optimistic locking for pipeline edits
- **Context:** Team members move the same cards.
- **Decision:** A `version` column. An update with a stale version returns 409 and the UI refetches.
- **Alternatives:** Last write wins (silent data loss); row locks (held across user think-time).
- **Consequences:** Conflicts become visible and are rare in practice.

### ADR-019: Every table with a workspace_id is under forced RLS, and the invite lookup needs no BYPASSRLS
- **Context:** `audit_events` and `llm_calls` carry `workspace_id` but had no policy, so the app role could read every tenant's rows. `app.find_invite()` is a security definer function, but forced RLS also filters the table owner, so it returned nothing for a user who is not yet a member.
- **Decision:** Forced RLS on `audit_events` (select inside the workspace, insert with a null or the current workspace) and `llm_calls` (own workspace, plus null-workspace rows for `app_worker` only). A platform admin (`users.is_platform_admin`, not writable by `app_user`) may read both across workspaces. `find_invite` sets the transaction-local `app.invite_token_hash`, and an `invite_by_token` select policy compares against it.
- **Alternatives:** Allow-list the two tables in the RLS test (leaves a cross-tenant read); a `NOLOGIN` role with `BYPASSRLS` owning the function (a bypass role); dropping `FORCE` on `invites` (weakens the invariant the test relies on).
- **Consequences:** The RLS test fails for any new table with a `workspace_id` and no policy. An audit event without a workspace must be written without `RETURNING`.

### ADR-020: The worker reads fan-out tables across workspaces, and writes only inside one
- **Context:** Matching and digests start from "all active profiles" and "all alerts", but `app_worker` has no `BYPASSRLS` and tenant policies depend on `app.workspace_id`.
- **Decision:** Role-scoped `select using (true)` policies for `app_worker` on `workspaces, memberships, subscriptions, company_profiles, profile_versions, alerts`. Every other tenant table, and every worker write, still needs `app.workspace_id`. The worker can update only `profile_versions.embedding` on tenant data it does not create.
- **Alternatives:** Security definer list functions (more SQL to maintain, same trust); deferring until step 12.
- **Consequences:** Fan-out jobs list workspaces first, then process each inside `withWorkspace`. The RLS test covers both the read and the write limits.

### ADR-021: Composite foreign keys keep references inside one workspace
- **Context:** Foreign key checks bypass RLS. A tenant could insert a row of its own workspace that points at another tenant's profile version, pipeline item or thread, and probe which ids exist.
- **Decision:** Parents carry `unique (workspace_id, id)`. Children reference `(workspace_id, parent_id)`. `pipeline_items.profile_id` uses `on delete set null (profile_id)` so the workspace column is never nulled.
- **Alternatives:** Check in the API only (one missed check leaks); triggers (more code than a constraint).
- **Consequences:** A cross-workspace reference fails with a foreign key error. Prisma models the relations with composite fields.

### ADR-022: The database enforces roles and column-level privileges
- **Context:** `app_user` could update any `users` column, including `is_platform_admin`, and any workspace member, a viewer included, could write tenant tables or change the workspace and its memberships. Role checks lived only in the API.
- **Decision:** `app_user` gets column grants on `users` (no `is_platform_admin`, `disabled_at` or `email` updates). Restrictive policies, applied only to `app_user`, use `app.has_role()` (read from the caller's own `memberships` row): viewers are read only, workspace updates need owner or admin, workspace deletes need the owner, membership and invite changes need owner or admin, and only an owner creates owners. The first owner of an empty workspace and the holder of a valid invite token are the two exceptions for inserting a membership.
- **Alternatives:** API checks only; a role setting passed by the client (as forgeable as `app.workspace_id`).
- **Consequences:** An API bug cannot turn a viewer into a writer, and a blocked update or delete changes zero rows rather than raising. Tables written by system actors (`notifications`, `usage_counters`, `subscriptions`) are not role restricted. The worker is not subject to these policies.

### ADR-023: Auth tables live in the main database and only `app_user` can touch them
- **Context:** Better Auth needs `user`, `session`, `account`, `verification` and `two_factor`. They hold password hashes and encrypted TOTP secrets and have no `workspace_id`, so RLS does not apply.
- **Decision:** One migration creates them, owned by `app_migrator`. `app_user` gets full DML on them and `app_worker` gets nothing. Apps reach them only through `createAuthClient` in `packages/db`, which exposes the five auth models and nothing else. `users.id` equals `user.id` by convention (no foreign key, so seeds and the signup transaction stay independent). Verification identifiers are stored hashed.
- **Alternatives:** Kysely over the shared `pg` pool (a second data layer); a dedicated `app_auth` role (stronger isolation, but a second connection string and pool for the API; recorded as a follow-up).
- **Consequences:** A SQL injection in tenant code running as `app_user` could read auth tables. The follow-up is to give the auth client its own role.

### ADR-024: A session is only trusted for a second factor if the row says so
- **Context:** Better Auth issues no session after a password when 2FA is on, but social sign-in and sessions that predate enrolment skip the challenge, and the library has no per-session marker.
- **Decision:** `session.two_factor_verified_at` is set on a successful TOTP or backup code (a new session after the challenge, a rotated session for a step-up). `AuthGuard` rejects any session of a user with 2FA enabled while it is null (`TWO_FACTOR_REQUIRED`). `PlatformAdminGuard` also requires it. A step-up keeps the original `created_at`, so it does not extend the 30 day cap. Step-up attempts are capped at 10 per user.
- **Alternatives:** Stripping Google sign-in for users with 2FA (breaks a supported flow); a cookie flag (forgeable without a signature).
- **Consequences:** A user who signs in with Google must enter a code once per session. The web layouts send `TWO_FACTOR_REQUIRED` to `/2fa`.

### ADR-025: Auth emails are queued by the API, not the outbox
- **Context:** Verify and reset emails must never send inline, but the outbox relay does not exist yet and a lost link is recoverable (the user asks again).
- **Decision:** A new `email` queue. Better Auth callbacks enqueue a job with a deterministic key (`verify|reset-<userId>-<digest of token>`) through BullMQ. The worker renders React Email and sends through Mailpit (SMTP) or Resend. Failed jobs are kept 24 hours because the payload contains a live link.
- **Alternatives:** Outbox plus relay now (more moving parts for no transactional need); sending inline (slow and leaks account existence through timing).
- **Consequences:** Redis holds live tokens for up to an hour (completed) or a day (failed), so Redis must stay private.

### ADR-026: CSRF is a signed double-submit token plus an origin check
- **Context:** SameSite=Lax alone does not cover subdomain cookie injection or same-site forgeries, and the web app proxies `/api` on the same origin.
- **Decision:** `GET /api/v1/csrf` sets the `tl_csrf` cookie (readable by the page, `SameSite=Lax`, `Secure` on https) with `nonce.hmac` signed by the auth secret. Every non-safe request under `/api/` must send the same value in `x-csrf-token`, and its `Origin` and `Sec-Fetch-Site` must be same origin. Only `/api/v1/webhooks/` is exempt. Session cookies are host only: `tl.session_token`, prefixed `__Secure-` on https.
- **Alternatives:** Token bound to the session (more state, no extra protection given the origin check); relying on Better Auth's origin check (it did not fire for our requests).
- **Consequences:** Non-browser clients must fetch a token first. The web client does this and retries once on a rejected token.

### ADR-027: The current workspace is a cookie, and invite previews are public
- **Context:** The web routes (`/app/...`) have no workspace segment, the API puts the workspace in the path, and the invite page must show who invited the visitor before they log in.
- **Decision:** The web keeps the selected workspace in an httpOnly `tl_ws` cookie set by a server action. The `(app)` layout reads it, validates it against the memberships from `/me` and falls back to the first membership, so a stale or forged value never grants anything (the API guard re-checks membership on every call). `GET /invites/:token` is public and rate limited per IP, resolves the token hash through `app.find_invite` and returns only the workspace name, inviter name, invited email and role. Revoking an invite deletes its row, so no schema change was needed. Seat limits are a no-op `SeatPolicy` until billing.
- **Alternatives:** A `/app/w/[id]` URL segment (touches every route and test); no preview endpoint (invitee sees nothing before login).
- **Consequences:** Links are not workspace specific, so a shared link opens in the viewer's last selected workspace. The preview reveals the invited email to anyone holding the token, which is already in that person's inbox.

### ADR-028: Billing events are enqueued directly, grants widened for the worker
- **Context:** The webhook must acknowledge fast and never lose an event. The outbox relay (ADR-011) does not exist yet. `stripe_events` already records every verified event and `processed_at` says whether it was applied.
- **Decision:** The webhook inserts the event, then enqueues `billing.process-event` with the job key `stripe-<event_id>`. If the enqueue fails it returns 500 so Stripe retries, and a redelivered but unprocessed event is enqueued again. The worker role gets `select, update` on `stripe_events` and `insert, update` on `subscriptions` (writes still need the workspace context). Entitlement counters use a single conditional upsert, not a read then write.
- **Alternatives:** Writing an outbox row in the same transaction (needs the relay first); processing inside the webhook request (slow, couples the response to Stripe API latency).
- **Consequences:** Delivery relies on Stripe retries for the narrow gap between insert and enqueue, which the redelivery rule closes. Move billing onto the outbox when the relay lands. The relay exists since step 09, so this move is now possible and still open.

### ADR-029: Rename TenderLens to NoticeLens
- **Context:** Other live products already use the name TenderLens.
- **Decision:** The product is now NoticeLens. Package scope, compose project, database name, image names, Stripe price lookup keys and the domain follow. Applied migrations are untouched.
- **Alternatives:** Keeping the name and the overlap with the other products.
- **Consequences:** Existing local databases and volumes use the old name and must be recreated. `pnpm stripe:setup` creates new prices under the new lookup keys.

### ADR-030: A backfill is one job that walks the days and waits for the lock
- **Context:** A backfill must cover a date range in day sized windows (FR-ING-05). The advisory lock (ADR-012) makes a second run skip instead of wait, so one job per day would silently drop days that start while another run holds the lock.
- **Decision:** `POST /admin/ingest/backfill` queues one `ingest.backfill` job keyed by the range. It runs `ingest.fetch-window` once per day in order, polls the lock every 15 s for up to 10 minutes per day, and carries on after a failed day. A range is at most 30 days and cannot reach into the future.
- **Alternatives:** One job per day (skips under the lock); holding the lock for the whole range (blocks the hourly run for hours).
- **Consequences:** A backfill can take a while but never skips a day. A day that fails is visible as a failed run, and the job fails only if the lock stays busy or the source is disabled. Backfill runs never move the watermark.

### ADR-031: The watermark advances on `succeeded` and `partial` runs
- **Context:** One malformed notice must not stop ingestion (FR-ING-06). If a partial run kept the watermark back, the same window would be read again every hour and the notice would still fail.
- **Decision:** The watermark moves to the window end when a run is `succeeded` or `partial`, and never when it is `failed`. Notices that failed to normalize live in `ingest_failures` and are retried from the admin page or by the overlap of later runs.
- **Alternatives:** Advance only on full success (one bad notice blocks the watermark forever); advance per page (a crash leaves a hole that the overlap may not cover).
- **Consequences:** A failed notice depends on its failure row, not on the window, to be retried. The 2 day overlap still covers late publications.

### ADR-032: Outbox keys repeat per content, sent rows are revived, and upserts carry a fetch time
- **Context:** The upsert job key is `ingest.upsert.{publicationNumber}.{contentHash}` (BullMQ rejects `:`). A notice that goes from content A to B and back to A would reuse A's key, and a delayed job for an older fetch could run after a newer one.
- **Decision:** Inserting an outbox row for an existing key revives it when its status is `sent` or `dead`, and leaves a `pending` row alone. The payload carries `fetchedAt`, and `upsertNotice` skips a job fetched before the current version was stored. The fetch counts a notice as new, versioned or unchanged only when its outbox row was actually queued.
- **Alternatives:** A run id in the key (breaks dedup of the overlap window); a TED version number (not exposed reliably); never reviving rows (silently drops reverts).
- **Consequences:** A completed BullMQ job with the same id can still dedupe a revived row while its history is retained (1 hour). Reverts are rare and the next hourly run enqueues them again.

### ADR-033: SafeFetch is its own package, with address pinning deferred
- **Context:** The worker is the only service that calls outside hosts, and `docs/security.md` requires an allowlist and private range checks.
- **Decision:** `packages/safe-fetch` takes an explicit host allowlist, requires https, resolves the host and rejects private, loopback, link local, mapped, NAT64 and 6to4 addresses, follows only same host redirects (3 at most), and caps the response at 10 MB and the request at 15 s. The worker allows `api.ted.europa.eu` only, and `TED_API_URL` must point there.
- **Alternatives:** A helper inside the worker (the API will need it too); an undici agent that pins the resolved address (more code, only matters if the allowlisted DNS is hostile).
- **Consequences:** The address is checked but not pinned, so a DNS rebinding window remains. Step 19 closes it by pinning the connection and rate limits the backfill endpoint.

### ADR-034: One open failure per notice and stage, and a cap on outbox retries
- **Context:** `ingest_failures` was written with check then insert, and concurrent writers (a fetch run and an admin retry do not share the ingest lock) could duplicate rows. A poison outbox row retried forever.
- **Decision:** A partial unique index allows one open failure per notice and stage, and `recordFailure` is an upsert that increments `attempts` and sets `dead_lettered` at 5. A second partial index serves the admin list. The migration first resolves older duplicate open rows. The outbox relay marks a row `dead` after 10 failed enqueues and logs it, and a repeated key revives it (ADR-032).
- **Alternatives:** An advisory lock around check then insert (works but needs every writer to use it); a dead letter table for the outbox (more moving parts for a rare case).
- **Consequences:** Dead outbox rows are visible only in logs and the table for now. Surfacing them on the admin health card is a possible later step.

### ADR-035: Summaries are requested on demand, and summarize is optional in the pipeline state machine
- **Context:** ADR-007 makes summaries lazy, but the first doc draft had `embedded -> summarized -> matched` and matching reads no summary. The enrich worker cannot see "any match with a feature score of 40 or more" or "opened" either, because `matches` and `pipeline_items` are tenant tables under forced RLS and the worker has no cross workspace read on them.
- **Decision:** `pipeline_state` moves `fetched -> translated -> embedded -> matched`, with `summarized` as an optional step between `embedded` and `matched`. Any working state can move to `failed`, and `failed` is terminal. One function (`transitionState`) owns the table and writes `failed_stage`. A pending summary is `summary IS NULL`. `requestSummary(tx, versionId)` queues `enrich.summarize-extract` with the key `enrich.{versionId}.summary.v1`. The match job (score of 40 or more), the tender detail open and the save action call it from their own workspace context, so no RLS change is needed. A summary that arrives after matching fills the column and does not move the state. A translation whose numbers differ from the source is rejected, recorded as a `translate` failure and retried, and the version becomes `failed` when attempts run out.
- **Alternatives:** A worker read policy or `SECURITY DEFINER` function on `matches` and `pipeline_items` so the enrich job decides alone (needs a migration and widens what the worker can read); keeping the state machine linear (matching would wait for summaries, which defeats lazy summarization); storing a review flag for a changed translation (schema change, and a flagged translation would still be indexed).
- **Consequences:** Until step 12 and step 13 call `requestSummary`, no notice gets a summary except through the admin backlog. A failed translation leaves the notice out of search and matching until the run is retried by hand. The admin pipeline card counts states plus the versions that already hold a summary.

### ADR-036: Extraction results live on the BullMQ job, not in a table
- **Context:** `GET /w/:id/jobs/:jobId` and the `/w/:id/events` stream need the extraction result. There is no `jobs` table, and a table would need a migration and RLS for a result the client reads once.
- **Decision:** The API adds the `profile.extract` job with `jobId` equal to its key. The handler returns the validated extraction and BullMQ stores it as the return value. The API reads the job, answers 404 unless the payload `workspaceId` matches the path, and maps the state to `queued`, `running`, `completed` or `failed`. A failed job carries `CODE: message` as its reason. The worker also publishes the final status on Redis so the SSE stream can push it. The client keeps polling as a fallback.
- **Alternatives:** A tenant `jobs` table (durable, needs a migration and approval); keeping the result only in the SSE event (lost when the client reconnects).
- **Consequences:** A result survives about an hour (completed job retention). The user saves the reviewed profile well before that, and the saved profile is the durable record. Pasted text sits in Redis for the same hour. A failed job with the same key is removed and re-added on the next request.

### ADR-037: The API inserts profile versions and the worker embeds them
- **Context:** `app_worker` can only update `profile_versions.embedding`, and the API does not load the embedding model.
- **Decision:** `POST` and `PUT` on profiles insert the version, move `current_version_id` and insert a `profile.embed` outbox row in one transaction. The worker computes the embedding of the canonical text (`query: ` prefix), sets it, and queues the profile match job (ADR-038) only when the version is still the profile's current one and the profile is active. The API writes the outbox with `on conflict do nothing` and no conflict target, because `app_user` has insert only (a conflict target needs select on the column). The worker handler also checks that the row belongs to the payload workspace, because `worker_read` (ADR-020) lets it read every workspace.
- **Alternatives:** Loading the model in the API (breaks the stateless API); granting the worker insert on `profile_versions` (widens the grant for no gain).
- **Consequences:** A new version has a null embedding until the worker runs, and matching waits for it. The profile count limit is checked under a lock on the subscription row, like seats.

### ADR-038: One profile match job instead of tender batches
- **Context:** Step 11 queued `match.profile-batch` jobs, each with 200 open tender ids. The candidate SQL of ADR-009 ranks the whole open set, so a batch cannot produce a top 200.
- **Decision:** `profile.embed` queues one `match.profile-against-tenders` job per profile version (key `match.profile.{profileVersionId}.{weightsVersion}`). It runs the candidate SQL, scores, and upserts. The batch job, payload schema and batch size are removed.
- **Alternatives:** Scoring every open tender in batches (no retrieval, no RRF, load grows with the tender count).
- **Consequences:** Retrieval is capped at 400 candidates per profile version. A tender that never reaches the top 400 is still matched when it is new, by `match.tender-against-profiles`.

### ADR-039: Match filters, persist floor and score calibration
- **Context:** An exact value range filter would make the value feature dead (everything inside the range scores 1). e5 similarities between 0.7 and 0.9 give almost no spread.
- **Decision:** The value filter is the preferred range widened by a factor of 2 on each side and the value feature decays to 0 at that edge. Tenders without a EUR value pass the filter and score 0.5. The similarity is rescaled between 0.72 and 0.88. Matches below a feature score of 25 are not stored. All constants are in `MATCH_CONFIG` and change only with a new weights version.
- **Alternatives:** Exact range filter; raw similarity; storing every candidate.
- **Consequences:** No currency conversion yet, so non-EUR tenders are always "unknown value". The constants were first calibrated in ADR-042.

### ADR-040: Judge budget is a Redis counter claimed at call time
- **Context:** The judge is limited to 30 candidates per profile per day, and jobs can be retried, deferred by the quota scheduler or run twice.
- **Decision:** The match jobs queue at most `30 - used` judge jobs, best feature score first. The judge job claims one slot atomically (Lua script, 2 day expiry) right before the model call and releases it when the call throws, including quota deferral. A stored judgement with the current prompt version makes the job a no-op. A judgement is blended as `0.6 * feature + 0.4 * (50 + 50 * confidence * (relevant ? 1 : -1))`.
- **Alternatives:** Counting in Postgres (a write per call); queueing all candidates and cutting off later.
- **Consequences:** A cached gateway answer still uses a slot. A day boundary crossed while jobs wait uses the new day's budget.

### ADR-041: The API loads the embedding model lazily for semantic search
- **Context:** ADR-037 keeps the model out of the API. Semantic feed search embeds the user's search text on request.
- **Decision:** `@noticelens/embeddings` is imported on the first semantic query only, with an LRU of 100 query vectors. A load failure returns 503 `LLM_UNAVAILABLE` for that request and keyword search keeps working.
- **Alternatives:** An embed job and polling (two step search); a separate embedding service.
- **Consequences:** The first semantic query pays the model load, and an API instance that serves semantic search holds the ONNX model in memory. The worker is still the only place that writes embeddings.

### ADR-042: Keyword query by words and mw-v2 calibration
- **Context:** The first run on the dev data (277 tender versions, 3 eval profiles) returned no keyword hit at all: the tsquery required whole services as phrases and the TED descriptions are short. Real similarities of notices to a profile sit between 0.79 and 0.85, so the 0.72 to 0.88 rescale left the semantic feature with little spread. Against the LLM judge verdicts on 41 matches the old feature score had no signal (mean 45.9 for relevant, 46.1 for not relevant).
- **Decision:** The tsquery is the distinct words (3 letters or more) of the services, technologies and sectors, ORed, and `ts_rank_cd` still ranks tenders that hold several of them close together. Weights `mw-v2`: semantic 0.35, cpv 0.25, keywords 0.25, value 0.10, country 0.05. Similarity is rescaled between 0.79 and 0.85, the keyword reference is 0.4 and the judge threshold is 35. The high score threshold (80), the persist floor (25) and the judge blend are unchanged.
- **Alternatives:** Phrase queries with a prefix match; a stoplist of generic words; more weight on the judge.
- **Consequences:** Generic words such as "data" or "management" produce keyword hits, which the judge then filters. The AUC of the feature score against the judge is 0.73 on 41 labelled matches, which is in sample and small, so it is a sanity check, not a measurement. A feature score of 80 or more needs an exact CPV hit as well as a strong text match, so `match_high` notifications will be rare. Recalibrate in the eval step.

### ADR-043: Checklist and bid assist results live in `tender_ai_results`, queue `tender-ai`
- **Context:** The checklist and the bid assistant depend on a profile version and a tender version, and the API must show them without calling a model.
- **Decision:** A tenant table keyed by kind, profile version, tender version and prompt version stores the result. A new queue `tender-ai` runs `tender.checklist` and `tender.bid-assist` with deterministic job keys. The worker has select and insert only, so a result is never rewritten and a new profile version produces a new row. Access is raw SQL, there is no Prisma model.
- **Alternatives:** Rely on the gateway cache; store on `matches`.
- **Consequences:** A prompt bump recomputes on the next open. Old rows stay for audit.

### ADR-044: Summary progress reaches the browser through waiter sets
- **Context:** Opening a tender requests a summary that can take minutes, and the summary job knows no workspace.
- **Decision:** The API adds the workspace to a Redis set `tender-waiters:{tenderVersionId}` (1 hour TTL) and queues the summary through the outbox. When the summary is stored, the worker reads and deletes the set and publishes a `tender` event to each workspace. The SSE stream names events by their type (`job` or `tender`).
- **Consequences:** A summary that finishes after the TTL is picked up by the 8 second refetch while the page is open.

### ADR-045: Bid assist quotes are verified and the allowance counts at queue time
- **Decision:** Strengths, gaps and risks carry an optional quote that must be found in the notice, which gives the recommendation sources. The entitlement is consumed when a new run is queued and is not refunded when the job fails. Cached results and repeats of a queued run never count. The recommendation never sets the decision.

### ADR-046: The API streams chat itself, with its own LLM runtime
- **Context:** Chat answers stream token by token and must stop when the client leaves. A queue hop through the worker would add latency and make cancellation awkward.
- **Decision:** The API builds the LLM runtime (`createLlmRuntime`) when `LLM_MODE` and `DATABASE_URL_WORKER` are set, because the gateway writes `llm_calls` and `llm_cache` through the worker role. Without them chat returns 503 `LLM_UNAVAILABLE`. A question counts against `chat_questions` once it passes validation, also when it is refused or the model is unavailable (no refund). A per user, per workspace limit of `CHAT_QUESTIONS_PER_MINUTE` (default 12) is checked first. Retrieval refuses without a model call when the best chunk similarity is below `CHAT_MIN_SIMILARITY` (default 0.8, to be calibrated with the `tl-chat-v1` questions).
- **Consequences:** The API holds a second database pool and the LLM provider keys. A thread belongs to one user and stays on the tender version it started on.

### ADR-047: Mentions use the email local part, and events publish after commit
- **Context:** `@mentions` need a handle per member, but `users` has no handle column and schema changes need approval. Pipeline and notification events must reach clients on both API instances without announcing changes that were rolled back.
- **Decision:** A handle is the lowercased part of the email before the `@`. Mentions resolve only against the workspace's members, in join order, so two members with the same local part resolve to the earlier one. The comment box suggests members, so users pick instead of typing. Pipeline writes are gated by the plan's `pipeline` flag (Free is off, reads stay open). After the transaction commits the API publishes `pipeline` and `notification` events on the workspace Redis channel; a failed publish is logged and never fails the request. Notification rows are written in the same transaction as their cause, so the list is the source of truth and the stream is a hint. A `notification` event carries its `userId` and each stream only forwards its own.
- **Alternatives:** A `users.handle` column (stable when an email changes, but a migration, a backfill and a uniqueness rule); id tokens in the comment text (robust, but typed `@ana` would not work).
- **Consequences:** A changed email changes the handle, and old comments keep the ids they stored. A missed event is repaired by the refetch the client does on reconnect.

### ADR-048: Notifications are private to their recipient in the database
- **Context:** `notifications` was isolated by workspace only, so an API query that forgot `user_id` would show every member's notifications. The pipeline step also added list, order and filter paths that had no matching index.
- **Decision:** Restrictive policies let `app_user` select, update and delete only rows whose `user_id` is the current user. Insert stays open because teammates notify each other, so such an insert must not use `RETURNING`; the API generates the id and inserts without it. `app_worker` is not restricted, it fans out match notifications. The migration also adds indexes for the notification list and unread count, the board columns and assignee filter, and the newest-first comment and event history.
- **Alternatives:** Relying on the API filter alone (one missed `where` leaks); a security definer insert function (more code than a policy).
- **Consequences:** Any new `app_user` code that inserts a notification for another user must skip `RETURNING`. The RLS suite covers own-only read, update and delete.

