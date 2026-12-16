# NoticeLens: architecture

## Stack and repository

Key choices and their reasons are recorded in `docs/decisions.md`.

### Stack (versions checked 2026-11-27)

| Layer | Choice | Version | Notes |
|---|---|---|---|
| Runtime | Node.js | 26 LTS | Odd releases are not LTS. |
| Package manager | pnpm workspaces + Turborepo | latest stable | Monorepo, cached builds. |
| Frontend | Next.js (App Router) + React | 16.x | RSC for marketing pages, client components for app. |
| UI | Tailwind CSS v4 + shadcn/ui (Radix) | latest | Own tokens in `design/tokens.css`. |
| Forms | react-hook-form + zod | latest | Same zod schemas as API. |
| Data fetching | TanStack Query | v5 | Server state in app area. |
| Backend API | NestJS on Fastify adapter | 12.x | Core is ESM in v12. |
| Validation | zod via Standard Schema | | NestJS 12 supports Standard Schema validation. |
| ORM | Prisma | 7.x stable | Prisma 8 was a release candidate in Oct 2026. Move to 8 once it is GA. |
| Database | PostgreSQL + pgvector | 18 + pgvector 0.8.x | PG 19 released 2026-11-19. 18 is the safer choice for a 2-week build. |
| Cache, queues, rate limits | Redis 8 + BullMQ | latest | |
| Auth | Better Auth (in the API) | latest | Email/password, Google OAuth, email verification, TOTP 2FA, sessions in Postgres. |
| Payments | Stripe, test mode only | latest API version | Checkout, Customer Portal, webhooks. |
| Email | Resend (prod) / Mailpit (dev) | | React Email templates. Check the Resend free tier. |
| LLM | Gemini (primary) + Groq (fallback) | | Free tiers only. See `docs/ai.md`. |
| Embeddings | `multilingual-e5-small` run locally in the worker | | 384 dims, MIT license, no quota. Alternative: `gemini-embedding-001`. |
| File storage | MinIO (dev) / S3-compatible bucket (prod) | | Oracle Object Storage (Always Free, S3-compatible API) or Cloudflare R2. |
| Proxy | nginx | stable | TLS, load balancing, rate limits, security headers. |
| Containers | Docker + Docker Compose | latest | One compose file per environment. |
| CI/CD | GitHub Actions + GHCR | | Build, test, push images, deploy over SSH. |
| Hosting | Oracle Cloud Always Free: one Ampere A1 VM (ARM64), 2 OCPU / 12 GB, EU region | $0 | Fallback: a ~3.5 GB x86 KVM VPS (~$30/year). Images are built multi-arch so either works. |
| Observability | pino logs, Prometheus `/metrics`, Grafana, Sentry free tier | | |
| Tests | Vitest, Testcontainers, Playwright, k6 | | |

### Monorepo layout

```
<app>/
  apps/
    web/            Next.js 16: marketing, auth, app, admin
    api/            NestJS 12: REST API, auth, billing, webhooks
    worker/         NestJS standalone app: BullMQ processors, cron jobs
  packages/
    db/             Prisma schema, migrations, SQL for RLS, seed
    shared/         zod schemas, DTO types, enums, error codes
    llm/            LLM gateway: providers, quota, cache, prompts, FakeProvider
    embeddings/     local embedding model wrapper
    email/          React Email templates
    config/         eslint, tsconfig, prettier presets
  infra/
    nginx/          nginx.conf, conf.d/*.conf
    compose/        compose.dev.yml, compose.prod.yml
    scripts/        deploy.sh, backup.sh, restore.sh
  eval/             labeled datasets, eval runner, reports (committed)
  load/             k6 scripts
  docs/             these docs
  design/           tokens.css, logos
  .github/workflows ci.yml, deploy.yml, nightly-eval.yml
```

### Conventions
- TypeScript strict everywhere. No `any` without a comment saying why.
- Errors: every API error returns `{ error: { code, message, requestId } }`. Codes live in `packages/shared/errors.ts`.
- IDs: UUIDv7 (time-sortable) generated in Postgres with `uuidv7()`, which is built into PG 18.
- Time: store `timestamptz` in UTC. Show times in the user's timezone.
- Money: integer minor units (cents) plus a currency code.
- Commits: Conventional Commits. One feature per PR, with CI green before merge.
- Every PR description says what changed and how it was tested.

## System design

### Context
```mermaid
flowchart LR
  user[Users] --> nginx
  recruiter[Visitor] --> nginx
  nginx --> web[Next.js web]
  nginx --> api1[API 1]
  nginx --> api2[API 2]
  web --> api1
  web --> api2
  api1 & api2 --> pg[(Postgres + pgvector)]
  api1 & api2 --> redis[(Redis)]
  worker[Worker] --> pg
  worker --> redis
  worker --> ted[TED Search API]
  worker --> llm[Gemini / Groq]
  api1 & api2 --> llm
  api1 & api2 --> stripe[Stripe test]
  stripe -- webhooks --> nginx
  worker --> mail[Resend]
```

### Components
| Component | Responsibility |
|---|---|
| `apps/web` | Marketing pages (static, ISR for Explore and Quality), auth pages, app and admin UI. Talks to the API only (no direct DB access). |
| `apps/api` | REST API, auth (Better Auth), workspace guard, RLS session context, billing, webhooks, chat streaming (SSE), entitlements, rate limits. Stateless. |
| `apps/worker` | All background work: ingestion, enrichment, embedding, matching, alerts, digests, eval runs, archiving, materialized view refresh. Owns the local embedding model. |
| `packages/llm` | Gateway with quota scheduler, failover, cache, record/replay. |
| Postgres | System of record, vectors (pgvector HNSW), full-text search (tsvector), materialized views for insights. |
| Redis | BullMQ queues, rate limits, token buckets, entitlement cache, SSE pub/sub between API instances. |

### Queues (BullMQ) and pipeline
```mermaid
flowchart LR
  cron[cron: every hour] --> fetch[ingest.fetch-window]
  fetch -->|per notice| upsert[ingest.upsert-notice]
  upsert -->|new version| lang[enrich.detect-translate]
  lang --> chunk[enrich.chunk-embed]
  chunk -.->|on demand| summ[enrich.summarize-extract]
  chunk --> match[match.tender-against-profiles]
  match --> judge[match.llm-judge]
  judge --> notify[notify.high-score-match]
  cron2[cron: every 15 min] --> digest[alerts.digest-due-users]
```
| Queue | Concurrency | Rate limit | Attempts | Notes |
|---|---|---|---|---|
| `ingest` | 2 | TED: 1 req/s | 5, exp backoff | Polite to a public API. |
| `enrich` | 2 | via LLM gateway buckets | 5 | Translation and summary are cached by content hash. A quota deferral moves the job to delayed without using an attempt. |
| `profile` | 2 | via LLM gateway buckets | 3 | Profile extraction (interactive priority) and profile embedding. |
| `embed` | 1 | CPU bound | 3 | Batches of 32 chunks. |
| `match` | 4 | | 3 | Pure SQL plus scoring. |
| `llm-judge` | 2 | via buckets, background priority | 5 | |
| `tender-ai` | 2 | via buckets, background priority | 5 | `tender.checklist` and `tender.bid-assist`, enabled with `DETAIL_ENABLED=true` |
| `alerts` | 2 | | 5 | Idempotency key per user per day. |
| `billing` | 1 | | 10 | Stripe events. |
| `eval` | 1 | | 1 | Long running, admin triggered or nightly. |
| `email` | 4 | | 5 | Auth emails (verify, reset, new device, invite). The API enqueues directly with a deterministic job key. |

Retries use exponential backoff with a 2 s base (5 s for `billing`, 3 s for `email`, none for `eval`). Concurrency, attempts and backoff live in `packages/shared/src/queues.ts` and are applied by the worker's queue module.

Job rules:
- Every job payload carries `jobKey` (deterministic, for example `enrich.{noticeVersionId}.summary.v3`). The job id is the key, so BullMQ drops duplicates. Keys cannot contain `:` (BullMQ rejects it in custom job ids) and cannot be purely numeric; `jobKeySchema` enforces this. A handler rejects a job whose id differs from its `jobKey`, except handlers that opt in with `schedulerJobs` (BullMQ job schedulers generate their own ids, and the scheduler id already dedupes across workers).
- Every handler is idempotent: it checks the target row's state before doing work and writes results with upserts.
- Handlers write their result and the next job enqueue in one transaction using the outbox pattern: insert into `outbox` in the same transaction, a relay (every 1 s, batch of 100, `FOR UPDATE SKIP LOCKED`) pushes outbox rows to BullMQ and marks them sent. A row whose enqueue keeps failing backs off exponentially (up to 5 minutes) and is marked `dead` after 10 attempts, with an error log. Enqueueing the same job key again revives a `sent` or `dead` row, which is how a repeated or reverted notice is delivered again. This prevents "DB committed but job never enqueued".

Ingest jobs (queue `ingest`, handlers in `apps/worker/src/jobs/ingest-*.handler.ts`):
| Job | Key | What it does |
|---|---|---|
| `ingest.fetch-window` | scheduled: `ingest.fetch-window.scheduled`, backfill day: `ingest.fetch-window.backfill.{yyyymmdd}` | Runs one ingestion window under the advisory lock. |
| `ingest.upsert-notice` | `ingest.upsert.{publicationNumber}.{contentHash}` | Upserts buyer, tender and version in one transaction. Enqueued only through the outbox. |
| `ingest.backfill` | `ingest.backfill.{yyyymmdd}.{yyyymmdd}` | Walks a date range one day at a time through `ingest.fetch-window` and waits for the lock instead of skipping. |
| `ingest.retry-failure` | `ingest.retry.{failureId}.{attempts}` | Refetches one notice by publication number and re-runs normalize and upsert. |

Enrichment jobs (handlers in `apps/worker/src/jobs/enrich-*.handler.ts`, enabled by `ENRICH_ENABLED`):
| Job | Queue | Key | What it does |
|---|---|---|---|
| `enrich.detect-translate` | `enrich` | `enrich.{versionId}.translate` | Translates title and description in one call when the language is not English, checks that every number survived, stores `title_en` and `description_en`, then queues `enrich.chunk-embed`. Enqueued by `upsertNotice` for a new or reverted version. |
| `enrich.chunk-embed` | `embed` | `enrich.{versionId}.chunk-embed` | Builds the English text from title, description and lots, chunks it (about 400 to 600 tokens, 80 overlap, never across sections), embeds in batches of 32 and replaces the version's `tender_chunks` rows in one transaction, then queues `match.tender-against-profiles`. |
| `enrich.summarize-extract` | `enrich` | `enrich.{versionId}.summary.v1` | Runs `tender.summarize` and `tender.requirements`, drops requirements whose quote is not in the source and stores both. Queued only by `requestSummary` (ADR-035). |

Profile jobs (handlers in `apps/worker/src/jobs/profile-*.handler.ts`, enabled by `PROFILES_ENABLED`, which also needs `LLM_MODE` and the `S3_*` settings):
| Job | Queue | Key | What it does |
|---|---|---|---|
| `profile.extract` | `profile` | `profile.extract.{workspaceId}.{sha32}.v1` | Added by the API. Reads the uploaded file from object storage (or uses pasted text), extracts text with `pdfjs-dist` or `mammoth` (50 pages, 30 s), calls `profile.extract` with workspace cache scope and returns the result as the job's return value. Publishes a `job` event on completion and on the last failed attempt. |
| `profile.embed` | `profile` | `profile.embed.{profileVersionId}` | Queued through the outbox by the API in the same transaction as the version. Embeds the canonical profile text with the `query: ` prefix, writes the vector, and when the version is still current queues one `match.profile-against-tenders` job (key `match.profile.{profileVersionId}.mw-v1`). |

Each stage does nothing when its output already exists or the version has moved past it. Failures are recorded in `ingest_failures` with the stage, and the version becomes `failed` only when the last attempt of a translate or embed job fails. `pnpm --filter @noticelens/worker enrich:backlog` queues versions still in `fetched`.

### Ingestion state machine
```
ingest_runs: pending -> running -> succeeded | failed | partial
tender_versions.pipeline_state: fetched -> translated -> embedded -> [summarized] -> matched  (any -> failed(stage), see ADR-035)
```
- Watermark: `ingest_sources.last_success_published_at`. A run covers `[watermark - 2 days overlap, now]`. The overlap catches late publications. Idempotency makes the overlap safe.
- Only one ingestion run at a time: Postgres advisory lock `pg_try_advisory_lock(hashtext('ingest:ted'))`. A second worker skips.
- Content hash (sha256 of the canonical normalized JSON, keys sorted, CPV and NUTS codes sorted) decides whether a fetched notice is new, unchanged, or a new version.
- A run pages through TED. For each page it normalizes every notice, looks up the current version hash in one query, and in one transaction writes the outbox rows (`ingest.upsert-notice`, only for new or changed notices), the `ingest_failures` rows for notices that failed to normalize, and the run counters. `created_new`, `versioned` and `unchanged` are therefore decided at fetch time, and a notice that is already queued but not yet processed counts as unchanged.
- A malformed notice is isolated: it becomes an `ingest_failures` row (stage `normalize`) and the run ends `partial`. There is at most one open failure per notice and stage (partial unique index `ingest_failures_open_unique`), recorded with an upsert, so concurrent writers cannot duplicate it. A repeat failure increments `attempts`, and at 5 attempts `dead_lettered` is set. Upsert job failures count the BullMQ attempts. A success resolves the open failures of that notice.
- The watermark advances to the window end when the run is `succeeded` or `partial`, never when it is `failed`. Backfill runs never move it. A first run with no watermark looks back `INGEST_INITIAL_LOOKBACK_DAYS` (default 3) before applying the overlap.
- A run that was left `running` by a dead worker is marked `failed` (abandoned) by the next run, which already holds the lock. The lock is a session level advisory lock on its own connection, so it is released if the worker dies.
- Admin retry of a failure needs no counter change. A successful retry resolves the failure, a failed one records the error and increments `attempts`. Only stages `fetch`, `normalize` and `upsert` can be retried so far.

### External APIs

**TED Search API v3** (verified against the live API on 2026-12-03). `POST https://api.ted.europa.eu/v3/notices/search`, anonymous, JSON in and out. Only the host `api.ted.europa.eu` is allowlisted in SafeFetch.

Request body:
```json
{
  "query": "publication-date>=20261130 AND publication-date<=20261202 AND (classification-cpv=72* OR classification-cpv=48*) AND buyer-country IN (DEU AUT NLD)",
  "fields": ["publication-number", "..."],
  "limit": 250,
  "paginationMode": "ITERATION",
  "iterationNextToken": "<token from the previous page>"
}
```
- Expert query syntax: dates are `YYYYMMDD` (day granularity, both bounds inclusive), CPV prefixes use a trailing `*`, countries are ISO 3166-1 alpha-3 (`DEU`, `AUT`, `NLD`) in `IN (...)`. Combine with `AND`, `OR` and parentheses.
- `limit` is at most 250. An unknown value in `fields` returns HTTP 400 listing all supported fields.
- ITERATION pagination: the response carries `iterationNextToken`. Send it back with the same query and fields to get the next page. Stop when a page returns no notices. `totalNoticeCount` is the total for the query and `timedOut` flags a server side timeout (treat `true` as a failed page).
- Response: `{ notices: [...], totalNoticeCount, iterationNextToken, timedOut }`. A notice is a flat object keyed by field name. Absent fields are omitted, so every field is optional.
- Multilingual fields are objects keyed by lowercase ISO 639-2 code (`{"deu": "..."}`), some map to arrays. List fields can contain duplicates (CPV codes repeat per lot). `buyer-name` is `{lang: [names]}`.
- `publication-date` looks like `2026-11-30+01:00` (date with offset, not a timestamp).
- `links` is always returned and holds `html`, `pdf`, `pdfs` and `xml` maps keyed by uppercase ISO 639-2 code, which gives the TED URL.
- Rate limit: we send 1 request per second (`TED_RATE_PER_SEC`). On 429 or 5xx, retry with exponential backoff and honor `Retry-After`.

Requested fields (all optional in the response):

| Purpose | Fields |
|---|---|
| Identity | `publication-number`, `notice-type`, `form-type`, `procedure-type`, `official-language` |
| Text | `notice-title`, `title-proc`, `description-proc`, `title-lot`, `description-lot` |
| Buyer | `buyer-name`, `buyer-country`, `buyer-city` |
| Classification and place | `classification-cpv`, `place-of-performance` (NUTS codes and country) |
| Value | `estimated-value-proc`, `estimated-value-cur-proc`, `estimated-value-lot`, `estimated-value-cur-lot` |
| Dates | `publication-date`, `deadline-receipt-tender-date-lot` |
| Lots and documents | `identifier-lot`, `document-url-lot`, `links` |

The raw response object is stored in `tender_versions.raw`. Field names change rarely, but the normalizer must treat every field as optional and fixtures under `apps/worker/test/fixtures/ted/` pin the shapes we rely on.

### Matching design
1. Candidate generation in SQL (`matchCandidatesQuery` in `packages/db/src/vector.ts`, one query per profile version). Filters: current, not archived, deadline in the future, state `embedded`, `summarized` or `matched`, country in the profile preferences, value inside the preferred range widened by a factor of 2 on each side (value null or not in EUR is allowed).
   - Vector: top 200 chunks by cosine distance to the profile embedding, grouped to the best chunk per tender. The transaction sets `hnsw.ef_search = 100` and `hnsw.iterative_scan = relaxed_order` so the filters cannot starve the scan (pgvector 0.8).
   - Keyword: top 200 tenders by `ts_rank_cd(search_tsv, tsquery, 32)`. The tsquery is built in code from the profile services, technologies and sectors (the distinct words of all of them, at least 3 letters, ORed, letters and digits only; whole phrases almost never occur in the short TED descriptions).
   - Reciprocal Rank Fusion (k = 60) picks and orders at most 400 candidates. The exact best chunk similarity and keyword rank of every candidate come from one lateral join, so a keyword only hit still has a real similarity.
2. Feature score (`packages/shared/src/scoring.ts`, weights `mw-v2`): `100 * (0.35 semantic + 0.25 cpv + 0.25 keywords + 0.10 value + 0.05 country)`, every feature in [0, 1].
   - semantic: best chunk similarity rescaled between 0.79 and 0.85 (the similarities of real notices to a profile sit between 0.79 and 0.85).
   - cpv: best pair of profile and tender codes, by common prefix length of the 8 digit codes (2: 0.2, 3: 0.4, 4: 0.6, 5: 0.8, 6 or 7: 0.9, 8: 1).
   - keywords: `ts_rank_cd` divided by 0.4, capped at 1.
   - value: 1 inside the range, linear to 0 at half the minimum or twice the maximum, 0.5 when unknown.
   - country: 1 when in the preferred list. The SQL filter already enforces it, so it is a flat offset for candidates.
   Only matches with a feature score of 25 or more are stored.
3. Two jobs write `matches`, both through the same scoring code so one pair gets one score: `match.profile-against-tenders` (new profile version, candidate SQL) and `match.tender-against-profiles` (new tender version against every active current profile version, same filters, one tender). Writes are `insert ... on conflict (profile_version_id, tender_version_id) do update` and never touch `status` or `judge`.
4. LLM judge (`match.llm-judge`, queue `llm-judge`) for matches with a feature score of 35 or more that have no judgement yet, at most 30 per profile per UTC day. The budget is a Redis counter (`judge:budget:{profileId}:{day}`) claimed atomically just before the call and released when the call fails. The match jobs only queue as many judge jobs as budget is left, best feature score first. The judge returns `{relevant, confidence, reasons[{text, quote}]}`. Quotes are verified against the notice text (normalized string match) and reasons with a fake quote are dropped. When no reason survives, the judgement is discarded and the match stays feature only.
5. Final score: `0.6 * feature + 0.4 * judge`, where `judge = 50 + (relevant ? 1 : -1) * 50 * confidence`. Without a judgement it is the feature score. The UI shows "AI judged" or "Feature score only".
6. A match with a final score of 80 or more notifies every owner, admin and member once (unique index `notifications_match_high_unique`).
7. Matches with a feature score of 40 or more also request the tender summary (ADR-035).

### RAG (Ask this tender)
- Chunking: by section headings from the notice structure (description, lots, criteria, conditions), then 400 to 600 tokens with 80 overlap. Each chunk stores section name and character offsets.
- Retrieval: hybrid (vector + keyword) restricted to `tender_version_id` in one query (`apps/api/src/chat/chat-sql.ts`): the notice's chunks are scoped first, so the vector leg is an exact scan and never loses chunks to the global HNSW post filter. Each leg returns 8, Reciprocal Rank Fusion (k = 60) orders them, and a LLM rerank is skipped in v1 to save quota. Top 5 go into the prompt.
- Answer: streamed over SSE. Citations `[1]` map to chunk ids. The UI highlights the passage.
- Refusal: if the best chunk similarity is below a threshold or the model answers "not in notice", show "The notice does not say. Check the documents on TED."
- SSE across 2 API instances: the stream is served by whichever instance received the request (no fan-out needed). Notifications use Redis pub/sub so either instance can push to a connected client.

### Concurrency and consistency
- Pipeline card moves: `update ... set stage=$1, version=version+1 where id=$2 and version=$3`. 0 rows updated returns 409 `CONFLICT_STALE`, and the UI refetches and shows who changed it.
- Usage counters: atomic upsert with a check in the same statement.
- Digest: unique row in `alert_deliveries(user_id, kind, period_key)` inserted before sending. If the insert conflicts, skip. The email provider idempotency key is the same value.
- Materialized views refresh `concurrently` (needs a unique index).

### Failure modes and handling
| Failure | Effect | Handling |
|---|---|---|
| TED API down or slow | No new notices | Retry with backoff, run marked `failed`, next hourly run covers the gap via watermark overlap. Admin page shows source health. |
| LLM 429 / quota exhausted | Summaries and judgements delayed | Token buckets pause background jobs. Feature score still works. UI shows "AI summary pending". |
| Both LLM providers down | No chat | Circuit breakers open, chat shows a clear error, cached summaries still shown. |
| Worker crash mid-job | Job in flight | BullMQ stalled job recovery re-runs it. Idempotent handlers make re-runs safe. |
| Redis restart | Queues briefly unavailable | AOF persistence on. Outbox relay re-pushes unsent rows. |
| Outbox row cannot be enqueued | One job never reaches the queue | Backoff, then `status = 'dead'` after 10 attempts and an error log. The next fetch that finds the notice still missing re-queues it. |
| Postgres down | App down | Health check fails, nginx returns a maintenance page. Restore from backup if data loss. |
| Stripe webhook retries / out of order | Wrong plan state | Dedup by event id, fetch the current subscription from Stripe on each event. |

### Scaling notes
- Read path scales horizontally (stateless API). Shown with 1 vs 2 API instances in k6.
- Worker scales by queue: embeddings are the CPU bottleneck, so they would move to a separate worker or a hosted embedding API.
- Vector index: HNSW is fine up to a few million chunks. Beyond that, partition chunks by month and archive old notices (already in FR-ING-07).
- Multi-region and HA are out of scope. I would move to managed Postgres with a replica first.

## Billing

Demo payments only. Stripe test mode keys, test cards (4242 4242 4242 4242). The pricing page says "Demo billing, no real charges."

### Model
- `plans`: code (`free`, `pro`, `team`), name, Stripe price id, monthly price in cents, limits jsonb (for example `{"profiles":1,"seats":1,"alerts":3,"askPerDay":10,"bidAssistPerMonth":3,"pipeline":false,"insights":"basic"}`, `null` means unlimited).
- `subscriptions`: workspace_id, plan_code, stripe_customer_id, stripe_subscription_id, status (`trialing`, `active`, `past_due`, `canceled`), current_period_end, cancel_at_period_end.
- `usage_counters`: workspace_id, metric, period_start, count. Incremented atomically with `insert ... on conflict do update set count = count + 1 returning count`, then compared with the limit in the same transaction.
- `stripe_events`: event_id (primary key), type, payload jsonb, received_at, processed_at, error.

### Flows
1. Upgrade: the web app calls `POST /w/:id/billing/checkout` (owner only) and the API creates a Checkout Session for the plan's price (`plans.stripe_price_id`, filled by `pnpm stripe:setup`) with `client_reference_id = workspaceId`, workspace metadata on the subscription and an idempotency key. The Stripe customer is created once per workspace and stored on `subscriptions`. A workspace that already has a subscription is sent to the portal instead (409). The browser is redirected to Stripe and returns to `/app/settings/billing?checkout=success`, where the page polls the summary until the plan changes.
2. Webhook `POST /webhooks/stripe`:
   - Raw body plus signature verification with the webhook secret. Reject with 400 `INVALID_SIGNATURE` if invalid or the timestamp is older than 5 min.
   - Insert into `stripe_events` with `on conflict (event_id) do nothing`. A duplicate whose `processed_at` is set returns 200 without work. A duplicate that is still unprocessed is enqueued again; the job key `stripe-<event_id>` deduplicates it.
   - Enqueue `billing.process-event` directly and return 200 fast. If the enqueue fails the response is 500 and Stripe retries. The outbox is not used here (ADR-028).
   - The worker loads the stored event, fetches the current subscription from the Stripe API (so event order does not matter), resolves the workspace (metadata, `client_reference_id`, then `stripe_customer_id`), and upserts `subscriptions` in one transaction together with `processed_at` and an audit event. It then deletes the entitlement cache key. A canceled subscription that is not the workspace's current one is ignored. Handled events: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.payment_failed`.
3. Manage: `POST /w/:id/billing/portal` returns a Customer Portal URL for cancel, change plan, and invoices.
4. Entitlements: `EntitlementService.check` reads the plan limits (cached in Redis for 60 s under `<prefix>:entitlements:<workspaceId>`, deleted by the worker), then increments `usage_counters` with `insert ... on conflict do update set count = count + 1 where count < limit returning count`. No returned row means the limit is reached, so the count never exceeds the limit under concurrency. `@RequiresEntitlement('chat_questions')` applies it as a guard after `@WorkspaceScope()` (declare it above `@WorkspaceScope()`, because the lowest decorator runs first). Over the limit returns 402 `PLAN_LIMIT_REACHED` with `details.upgradeUrl`. Seats are enforced the same way at invite time by `SeatPolicy` (members plus pending invites).
5. Downgrade: data over the new limit is kept but becomes read only. It is never deleted.

### Tests
- Signature failure returns 400.
- The same event delivered twice changes state once.
- Events delivered out of order end in the correct final state.
- A usage limit holds under 50 concurrent requests (no over-count).
- `pnpm stripe:trigger` runs the Stripe CLI `stripe trigger` for the five handled events against the local stack. The fixtures carry no workspace, so the worker records them as processed with a note; it checks signature, ingestion and the worker path end to end.

## Infrastructure and delivery

### Production topology (one VPS)
```
Internet
  |
nginx (443, TLS via certbot)  ---- static assets cached, gzip/brotli, headers, rate limits
  |-- /            -> web:3000      (Next.js, 1 instance)
  |-- /api/        -> upstream api  (NestJS, 2 instances: api-1:4000, api-2:4000, least_conn)
  |-- /api/events  -> upstream api  (SSE: proxy_buffering off, read timeout 1h)
  |
api-1, api-2  --->  postgres:5432 (pgvector)   redis:6379
worker (1 instance, concurrency per queue) ---> postgres, redis, LLM providers, external APIs
prometheus, grafana (bound to localhost, reached over SSH tunnel)
```
Why 2 API instances on one box: it proves the API is stateless (sessions and rate limits in Redis/Postgres, no in-memory state), it allows zero-downtime rolling deploys, and the k6 test can show 1 vs 2 instances. Be honest in the README that this is not high availability. The VPS is a single point of failure.

### nginx essentials (`infra/nginx/conf.d/app.conf`)
```nginx
upstream api_upstream { least_conn; server api-1:4000 max_fails=3 fail_timeout=10s; server api-2:4000 max_fails=3 fail_timeout=10s; keepalive 32; }
limit_req_zone $binary_remote_addr zone=public:10m rate=30r/s;
server {
  listen 443 ssl; http2 on; server_name example.com;
  # ssl_certificate ... (certbot)
  include /etc/nginx/snippets/security-headers.conf;
  client_max_body_size 12m;
  location /api/events { proxy_pass http://api_upstream; proxy_http_version 1.1; proxy_set_header Connection ""; proxy_buffering off; proxy_read_timeout 3600s; }
  location ~ ^/api/v1/w/[^/]+/tenders/[^/]+/chat$ { proxy_pass http://api_upstream; proxy_http_version 1.1; proxy_set_header Connection ""; proxy_buffering off; proxy_read_timeout 300s; }
  location /api/ { limit_req zone=public burst=60 nodelay; proxy_pass http://api_upstream; proxy_set_header X-Request-Id $request_id; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
  location /_next/static/ { proxy_pass http://web:3000; expires 1y; add_header Cache-Control "public, immutable"; }
  location / { limit_req zone=public burst=60 nodelay; proxy_pass http://web:3000; }
}
server { listen 80; server_name example.com; return 301 https://$host$request_uri; }
```
The API trusts `X-Forwarded-*` only from the nginx container network.

### Docker
- Multi-stage Dockerfiles, `node:26-slim` pinned by digest, `pnpm deploy --prod` for small images, non-root user, `HEALTHCHECK`.
- `compose.dev.yml`: postgres (pgvector image), redis (AOF on), mailpit, and stripe-cli (profile `stripe`, forwards to `/api/v1/webhooks/stripe`; start it with `pnpm dev:stripe`). Every service has a named volume. The apps run on the host through turbo with hot reload.
- api and worker are bundled with esbuild and SWC (decorator metadata, workspace packages inlined) by `packages/config/build`. The images run `node dist/main.js`.
- `compose.prod.yml`: nginx, web, api-1, api-2, worker, postgres, redis, prometheus, grafana. Named volumes for data. Memory limits on every service.
- Health: `/api/v1/health/live` (process up) and `/api/v1/health/ready` (DB and Redis reachable, migrations current; 503 with per-check status otherwise).
- Metrics: api and worker serve `/metrics` on a separate listener (`METRICS_HOST`, `METRICS_PORT`; defaults 127.0.0.1:9464 for api and 127.0.0.1:9465 for worker). In containers it binds `0.0.0.0` and the port is never published or proxied, so only Prometheus on the compose network can reach it.

### CI (`.github/workflows/ci.yml`, on every PR)
1. Install with pnpm cache.
2. Lint (eslint), typecheck, format check.
3. Unit tests.
4. Integration tests with Postgres and Redis service containers (RLS suite included).
5. Eval in replay mode. Fail if a metric drops below the gate in `eval/gates.json`.
6. Build images for linux/arm64 and linux/amd64 with Docker Buildx (QEMU). Trivy scan.
7. Playwright e2e against the compose stack (smoke subset on PRs, full on main).

### CD (`deploy.yml`, on push to main after CI)
1. Push images to GHCR tagged with the git SHA.
2. SSH to the VPS (deploy key, a restricted `deploy` user).
3. `docker compose pull`, then run migrations with a one-off container (`prisma migrate deploy`). Migrations must be backward compatible (expand, then contract in a later release).
4. Rolling restart: api-1, wait for ready, then api-2, then worker (the worker drains: stops taking new jobs, finishes current ones, max 60 s), then web.
5. Smoke check `/api/v1/health/ready` and the home page. On failure, redeploy the previous SHA automatically.
6. Post the result to a GitHub deployment status.

### Nightly (`nightly-eval.yml`)
Live eval run against real providers (small sample), committed report under `eval/reports/`, and a summary as a GitHub Actions artifact.

### Backups
- `pg_dump` nightly at 03:00, encrypted with `age`, uploaded to object storage. Keep 7 daily and 4 weekly.
- Restore drill: `infra/scripts/restore.sh` into a scratch container. Run it once before launch and note the time it took.

### Observability
- Logs: pino JSON with `requestId`, `userId`, `workspaceId`, `jobId`. Docker log rotation (10 MB x 5).
- Metrics (Prometheus): HTTP latency histogram by route, error rate, queue depth and job duration by queue, LLM calls by provider and status, LLM latency, token bucket fill, DB pool usage.
- Dashboards: one Grafana dashboard JSON committed in `infra/grafana/`.
- Errors: Sentry free tier for web and api. Scrub PII.
- Uptime: a free external uptime monitor on `/api/v1/health/ready`.

### VPS setup checklist
Oracle specifics: open ports 80 and 443 in both the VCN security list and the instance firewall (Ubuntu images ship iptables rules); attach a reserved public IP; use an Ubuntu LTS ARM64 image. Oracle may reclaim Always Free VMs that stay idle for 7 days, so the nightly backup and the restore drill are the recovery plan, and provisioning is scripted so a new VM takes under an hour.
Ubuntu LTS, a non-root sudo user, SSH keys only, root login disabled, ufw (22, 80, 443 only), fail2ban, unattended-upgrades, Docker from the official repo, swap 2 GB, timezone UTC.

## Configuration

Shared setup (nginx, compose, CI/CD, backups, observability): `docs/architecture.md`.

### Domains
`noticelens.suhag.me` (web) with `/api` on the same origin, so cookies stay first party.

### Recreating the local database after the rename
The database, compose project and roles script path were renamed from `tenderlens` to `noticelens`. An existing local stack keeps the old volume, so recreate it:
```
docker compose -f infra/compose/compose.dev.yml --env-file .env.example down -v
pnpm dev
pnpm db:migrate
pnpm db:seed
```
Update `DATABASE_URL*` in your local `.env` to use the `noticelens` database name. `down -v` deletes local data.

### Environment variables (`.env.example`)
```
NODE_ENV=
APP_URL=https://noticelens.example.com
DATABASE_URL=postgresql://app_user:...@postgres:5432/noticelens
DATABASE_URL_WORKER=postgresql://app_worker:...@postgres:5432/noticelens
DATABASE_URL_MIGRATOR=postgresql://app_migrator:...@postgres:5432/noticelens
REDIS_URL=redis://redis:6379
BETTER_AUTH_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_PRO=price_...
STRIPE_PRICE_TEAM=price_...
RESEND_API_KEY=
EMAIL_FROM="NoticeLens <hello@...>"
GEMINI_API_KEY=
GROQ_API_KEY=
LLM_MODE=live            # live | record | replay | fake
LLM_ENABLED=true
LLM_PRIMARY_MODEL=       # see ADR-007
LLM_FALLBACK_MODEL=      # see ADR-007
LLM_JUDGE_MODEL=         # must differ from the generator for faithfulness checks
EMBEDDING_MODEL=Xenova/multilingual-e5-small
INGEST_ENABLED=true     # off by default: starts the scheduler, outbox relay and ingest handlers
TED_API_URL=https://api.ted.europa.eu/v3/notices/search   # only api.ted.europa.eu is accepted
TED_RATE_PER_SEC=1
INGEST_INITIAL_LOOKBACK_DAYS=3
INGEST_SCOPE_CPV=72,48,79,71
INGEST_SCOPE_COUNTRIES=   # empty = all EU/EEA. Read by db:seed, the scope itself lives in ingest_sources.scope
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY=
S3_SECRET_KEY=
SENTRY_DSN=
```

### Scheduled jobs (BullMQ repeatable, in the worker)
| Job | Schedule (UTC) |
|---|---|
| `ingest.fetch-window` | every hour at :07 (job scheduler `ingest.fetch-window.hourly`) |
| `alerts.digest-due-users` | every 15 min |
| `alerts.deadline-reminders` | daily 06:00 |
| `insights.refresh` | every hour at :37 |
| `maintenance.archive-expired` | daily 02:30 |
| `maintenance.prune-llm-calls` | daily 02:45 |
| `eval.nightly-replay` | runs in GitHub Actions, not the worker |
| `outbox.relay` | every 1 s (loop with SKIP LOCKED) |

### Capacity estimate (to verify after the first week of ingestion)
- Notices in scope: estimate 300 to 800 per day across EU for the 4 CPV divisions. Check the real number on day 1 and write it here.
- Chunks: about 8 per notice. 90 days of 500/day = 45k notices = 360k chunks x 384 dims x 4 bytes = about 550 MB of vectors plus HNSW overhead. Fits in the 12 GB VM. If it does not fit, shorten retention.
- LLM calls per day: translate (about 60% of notices) + summarize + requirements = about 3 calls per notice, so 1,500 to 2,400 a day at 500 notices. This is above some free daily limits. Mitigation: summarize lazily (only when a notice scores above 40 for any profile or is opened), batch translate title + description in one call, and prefer Groq for background. The exact policy is set once the real free-tier limits are confirmed (ADR-007).
