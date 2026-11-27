# TenderLens: architecture

## Stack and repository

Key choices and their reasons are recorded in `docs/decisions.md`.

### Stack (versions checked 2026-11-27)

| Layer | Choice | Version | Notes |
|---|---|---|---|
| Runtime | Node.js | 26.13.1 LTS | Odd releases are not LTS. Node 27 is alpha. |
| Package manager | pnpm workspaces + Turborepo | latest stable | Monorepo, cached builds. |
| Frontend | Next.js (App Router) + React | 16.4.x + 19.3.x | RSC for marketing pages, client components for app. |
| UI | Tailwind CSS v4 + shadcn/ui (Radix) | latest | Own tokens in `design/tokens.css`. |
| Forms | react-hook-form + zod | latest | Same zod schemas as API. |
| Data fetching | TanStack Query | v5 | Server state in app area. |
| Backend API | NestJS on Fastify adapter | 12.6.x | Core is ESM in v12. |
| Validation | zod via Standard Schema | | NestJS 12 supports Standard Schema validation. |
| ORM | Prisma | 7.10.x stable | Prisma 8 is still a release candidate on 2026-11-27 (`latest` on npm is `8.0.0-rc.36`). Move to 8 once it is GA. |
| Database | PostgreSQL + pgvector | 18.7 + pgvector 0.8.7 | PG 19 released 2026-11-19. 18 is the safer choice for a 2-week build. Image: `pgvector/pgvector:0.8.7-pg18-trixie`. |
| Cache, queues, rate limits | Redis 8.12 + BullMQ 6.7 | latest | |
| Auth | Better Auth (in the API) | latest | Email/password, Google OAuth, email verification, TOTP 2FA, sessions in Postgres. |
| Payments | Stripe, test mode only | latest API version | Checkout, Customer Portal, webhooks. |
| Email | Resend (prod) / Mailpit (dev) | | React Email templates. Check the Resend free tier. |
| LLM | Gemini (primary) + Groq (fallback) | | Free tiers only. See `docs/ai.md`. |
| Embeddings | `multilingual-e5-small` run locally in the worker | | 384 dims, MIT license, no quota. Alternative: `gemini-embedding-001`. |
| File storage | Local volume (dev) / S3-compatible bucket (prod) | | Hetzner Object Storage or Cloudflare R2. |
| Proxy | nginx | stable | TLS, load balancing, rate limits, security headers. |
| Containers | Docker + Docker Compose | latest | One compose file per environment. |
| CI/CD | GitHub Actions + GHCR | | Build, test, push images, deploy over SSH. |
| Hosting | One Hetzner VPS, 4 vCPU / 8 GB | | Check prices live. 2 vCPU / 4 GB works if embeddings run off-peak. |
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
  chunk --> summ[enrich.summarize-extract]
  chunk --> match[match.tender-against-profiles]
  match --> judge[match.llm-judge]
  judge --> notify[notify.high-score-match]
  cron2[cron: every 15 min] --> digest[alerts.digest-due-users]
```
| Queue | Concurrency | Rate limit | Attempts | Notes |
|---|---|---|---|---|
| `ingest` | 2 | TED: 1 req/s | 5, exp backoff | Polite to a public API. |
| `enrich` | 2 | via LLM gateway buckets | 5 | Translation and summary are cached by content hash. |
| `embed` | 1 | CPU bound | 3 | Batches of 32 chunks. |
| `match` | 4 | | 3 | Pure SQL plus scoring. |
| `llm-judge` | 2 | via buckets, background priority | 5 | |
| `alerts` | 2 | | 5 | Idempotency key per user per day. |
| `billing` | 1 | | 10 | Stripe events. |
| `eval` | 1 | | 1 | Long running, admin triggered or nightly. |

Job rules:
- Every job payload carries `jobKey` (deterministic, for example `enrich:{noticeVersionId}:summary:v3`). The job id is the key, so BullMQ drops duplicates.
- Every handler is idempotent: it checks the target row's state before doing work and writes results with upserts.
- Handlers write their result and the next job enqueue in one transaction using the outbox pattern: insert into `outbox` in the same transaction, a relay (every 1 s, `FOR UPDATE SKIP LOCKED`) pushes outbox rows to BullMQ and marks them sent. This prevents "DB committed but job never enqueued".

### Ingestion state machine
```
ingest_runs: pending -> running -> succeeded | failed | partial
notice_versions.pipeline_state: fetched -> translated -> embedded -> summarized -> matched  (any -> failed(stage, error))
```
- Watermark: `ingest_sources.last_success_published_at`. A run covers `[watermark - 2 days overlap, now]`. The overlap catches late publications. Idempotency makes the overlap safe.
- Only one ingestion run at a time: Postgres advisory lock `pg_try_advisory_lock(hashtext('ingest:ted'))`. A second worker skips.
- Content hash (sha256 of the normalized JSON) decides whether a fetched notice is new, unchanged, or a new version.

### Matching design
1. Candidate generation in SQL (one query per profile, filtered by country, deadline in the future, value range):
   - Vector: top 200 tender chunks by cosine distance to the profile embedding (HNSW, `ef_search = 100`), grouped to tenders by best chunk.
   - Keyword: `ts_rank` over English text against profile keywords.
   - Combine with Reciprocal Rank Fusion (k = 60).
2. Feature score: `score = w1*semantic + w2*cpv_overlap + w3*country + w4*value_fit + w5*keyword`, normalized 0 to 100. Weights version `mw-v1`.
3. LLM judge for the top 30 candidates per profile per day (budgeted): returns `{relevant, confidence, reasons[{text, quote}]}`. Quotes are verified to exist in the notice text (string match after normalization). Reasons with a fake quote are dropped.
4. Final score: `0.6 * feature + 0.4 * judge` if judged, otherwise feature only. The UI shows which.
5. Stored in `matches` (unique on profile_version_id, tender_version_id).

### RAG (Ask this tender)
- Chunking: by section headings from the notice structure (description, lots, criteria, conditions), then 400 to 600 tokens with 80 overlap. Each chunk stores section name and character offsets.
- Retrieval: hybrid (vector + keyword) restricted to `tender_version_id`, top 8, then a lightweight rerank by the LLM is skipped in v1 to save quota. Top 5 go into the prompt.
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
- `plans`: code (`free`, `pro`, `team`), name, Stripe price id, monthly price in cents, limits jsonb (for example `{"profiles":1,"alerts":3,"aiChatsPerDay":10,"seats":1}`).
- `subscriptions`: workspace_id, plan_code, stripe_customer_id, stripe_subscription_id, status (`trialing`, `active`, `past_due`, `canceled`), current_period_end, cancel_at_period_end.
- `usage_counters`: workspace_id, metric, period_start, count. Incremented atomically with `insert ... on conflict do update set count = count + 1 returning count`, then compared with the limit in the same transaction.
- `stripe_events`: event_id (primary key), type, payload jsonb, received_at, processed_at, error.

### Flows
1. Upgrade: the web app calls `POST /billing/checkout` and the API creates a Checkout Session with `client_reference_id = workspaceId` and an idempotency key. The browser is redirected to Stripe.
2. Webhook `POST /webhooks/stripe`:
   - Raw body plus signature verification with the webhook secret. Reject if invalid or the timestamp is older than 5 min.
   - Insert into `stripe_events` with `on conflict (event_id) do nothing`. If nothing was inserted, return 200 (duplicate).
   - Enqueue `billing.process-event` and return 200 fast.
   - The worker applies the event in a transaction and sets `processed_at`. Out-of-order events are handled by fetching the current subscription from the Stripe API instead of trusting event order.
3. Manage: `POST /billing/portal` returns a Customer Portal URL for cancel, change plan, and invoices.
4. Entitlements: an `@RequiresEntitlement('alerts')` decorator plus a guard reads the plan limits (cached in Redis for 60 s, invalidated by the webhook). Over the limit returns 402 with code `PLAN_LIMIT_REACHED` and an upgrade link.
5. Downgrade: data over the new limit is kept but becomes read only. It is never deleted.

### Tests
- Signature failure returns 400.
- The same event delivered twice changes state once.
- Events delivered out of order end in the correct final state.
- A usage limit holds under 50 concurrent requests (no over-count).
- Use the Stripe CLI `stripe trigger` in a local integration script.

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
  location /api/ { limit_req zone=public burst=60 nodelay; proxy_pass http://api_upstream; proxy_set_header X-Request-Id $request_id; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
  location /_next/static/ { proxy_pass http://web:3000; expires 1y; add_header Cache-Control "public, immutable"; }
  location / { limit_req zone=public burst=60 nodelay; proxy_pass http://web:3000; }
}
server { listen 80; server_name example.com; return 301 https://$host$request_uri; }
```
The API trusts `X-Forwarded-*` only from the nginx container network.

### Docker
- Multi-stage Dockerfiles, `node:26-slim` pinned by digest, `pnpm deploy --prod` for small images, non-root user, `HEALTHCHECK`.
- `compose.dev.yml`: postgres (pgvector image), redis, mailpit, stripe-cli, and the apps with hot reload.
- `compose.prod.yml`: nginx, web, api-1, api-2, worker, postgres, redis, prometheus, grafana. Named volumes for data. Memory limits on every service.
- Health: `/api/health/live` (process up) and `/api/health/ready` (DB and Redis reachable, migrations current).

### CI (`.github/workflows/ci.yml`, on every PR)
1. Install with pnpm cache.
2. Lint (eslint), typecheck, format check.
3. Unit tests.
4. Integration tests with Postgres and Redis service containers (RLS suite included).
5. Eval in replay mode. Fail if a metric drops below the gate in `eval/gates.json`.
6. Build images. Trivy scan.
7. Playwright e2e against the compose stack (smoke subset on PRs, full on main).

### CD (`deploy.yml`, on push to main after CI)
1. Push images to GHCR tagged with the git SHA.
2. SSH to the VPS (deploy key, a restricted `deploy` user).
3. `docker compose pull`, then run migrations with a one-off container (`prisma migrate deploy`). Migrations must be backward compatible (expand, then contract in a later release).
4. Rolling restart: api-1, wait for ready, then api-2, then worker (the worker drains: stops taking new jobs, finishes current ones, max 60 s), then web.
5. Smoke check `/api/health/ready` and the home page. On failure, redeploy the previous SHA automatically.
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
- Uptime: a free external uptime monitor on `/api/health/ready`.

### VPS setup checklist
Ubuntu LTS, a non-root sudo user, SSH keys only, root login disabled, ufw (22, 80, 443 only), fail2ban, unattended-upgrades, Docker from the official repo, swap 2 GB, timezone UTC.

## Configuration

Shared setup (nginx, compose, CI/CD, backups, observability): `docs/architecture.md`.

### Domains
`tenderlens.suhag.me` (web) with `/api` on the same origin, so cookies stay first party.

### Environment variables (`.env.example`)
```
NODE_ENV=
APP_URL=https://tenderlens.example.com
DATABASE_URL=postgresql://app_user:...@postgres:5432/tenderlens
DATABASE_URL_WORKER=postgresql://app_worker:...@postgres:5432/tenderlens
DATABASE_URL_MIGRATOR=postgresql://app_migrator:...@postgres:5432/tenderlens
REDIS_URL=redis://redis:6379
BETTER_AUTH_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_PRO=price_...
STRIPE_PRICE_TEAM=price_...
RESEND_API_KEY=
EMAIL_FROM="TenderLens <hello@...>"
GEMINI_API_KEY=
GROQ_API_KEY=
LLM_MODE=live            # live | record | replay | fake
LLM_ENABLED=true
LLM_PRIMARY_MODEL=       # see ADR-007
LLM_FALLBACK_MODEL=      # see ADR-007
LLM_JUDGE_MODEL=         # must differ from the generator for faithfulness checks
EMBEDDING_MODEL=Xenova/multilingual-e5-small
TED_API_URL=https://api.ted.europa.eu/v3/notices/search
TED_RATE_PER_SEC=1
INGEST_SCOPE_CPV=72,48,79,71
INGEST_SCOPE_COUNTRIES=   # empty = all EU/EEA
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY=
S3_SECRET_KEY=
SENTRY_DSN=
```

### Scheduled jobs (BullMQ repeatable, in the worker)
| Job | Schedule (UTC) |
|---|---|
| `ingest.fetch-window` | every hour at :07 |
| `alerts.digest-due-users` | every 15 min |
| `alerts.deadline-reminders` | daily 06:00 |
| `insights.refresh` | every hour at :37 |
| `maintenance.archive-expired` | daily 02:30 |
| `maintenance.prune-llm-calls` | daily 02:45 |
| `eval.nightly-replay` | runs in GitHub Actions, not the worker |
| `outbox.relay` | every 1 s (loop with SKIP LOCKED) |

### Capacity estimate (to verify after the first week of ingestion)
- Notices in scope: estimate 300 to 800 per day across EU for the 4 CPV divisions. Check the real number on day 1 and write it here.
- Chunks: about 8 per notice. 90 days of 500/day = 45k notices = 360k chunks x 384 dims x 4 bytes = about 550 MB of vectors plus HNSW overhead. Fits in 8 GB RAM. If it does not fit, shorten retention.
- LLM calls per day: translate (about 60% of notices) + summarize + requirements = about 3 calls per notice, so 1,500 to 2,400 a day at 500 notices. This is above some free daily limits. Mitigation: summarize lazily (only when a notice scores above 40 for any profile or is opened), batch translate title + description in one call, and prefer Groq for background. The exact policy is set once the real free-tier limits are confirmed (ADR-007).

## External APIs

### TED Search API v3 (checked 2026-11-27)

Source of all tender data. Public, no API key, no authentication for searching published notices.

| Item | Value |
|---|---|
| Endpoint | `POST https://api.ted.europa.eu/v3/notices/search` |
| Docs | https://docs.ted.europa.eu/api/latest/search.html, https://docs.ted.europa.eu/ODS/latest/reuse/search-api.html, Swagger at https://api.ted.europa.eu/swagger |
| Request body | `query`, `fields`, `limit`, `page`, `scope` (`ACTIVE`, `LATEST`, `ALL`), `paginationMode` (`PAGE_NUMBER` or `ITERATION`), `iterationNextToken`, `checkQuerySyntax` |
| Query syntax | TED expert query: `field operator value`, combined with `AND` / `OR` and parentheses. Dates are `YYYYMMDD` (`publication-date>=20261120`). Wildcards work on codes (`classification-cpv=72*`). Example: `notice-type=cn-standard`. |
| Page size | `limit` max 250. Verified: 300 returns `SEARCH_EXCEEDS_MAX_LIMIT`. At most 10k fields per page (fields requested x notices per page). |
| `PAGE_NUMBER` mode | Up to 15,000 notices per query. Not used. |
| `ITERATION` mode | No cap on total notices. The first call returns `iterationNextToken`. Send it back unchanged in the next call, with the same query and fields, until a page returns no notices. Used by ingestion. |
| Rate limits | None published in the official docs or the Swagger file. Third-party pages mention 700 requests per minute but I could not confirm it on an official page. We use 1 request per second (`TED_RATE_PER_SEC=1`), retry on 429 and 5xx with backoff, and honour `Retry-After`. |
| Reuse and licence | The official pages fetched do not state licence text (the TED legal notice blocks automated fetching). Secondary sources say notices can be reused, including commercially, under Commission Decision 2011/833/EU with attribution (editorial content CC BY 4.0), and that GDPR still applies to contact persons in notices. **To verify by hand on the TED legal notice page before launch.** The app shows "Source: TED (Tenders Electronic Daily), © European Union" on tender pages and links back to the notice on ted.europa.eu. |

Response shape: `{ notices: [...], totalNoticeCount, iterationNextToken, timedOut }`. Each notice carries only the requested fields plus `links` (xml, pdf, html per language). Multilingual fields are objects keyed by lowercase ISO 639-3 code (`{"pol": "...", "deu": "..."}`). Lot level fields are arrays. Dates carry a timezone suffix (`2026-11-25+01:00`). Values are strings. Check `timedOut` and treat `true` as a failed page.

Working example (verified 2026-11-27):

```bash
curl -s -X POST https://api.ted.europa.eu/v3/notices/search \
  -H 'Content-Type: application/json' \
  -d '{
    "query": "publication-date>=20261125 AND (classification-cpv=72* OR classification-cpv=48* OR classification-cpv=79* OR classification-cpv=71*) AND buyer-country=DEU",
    "fields": ["publication-number", "publication-date", "notice-type", "title-proc", "buyer-name"],
    "limit": 100,
    "scope": "ACTIVE",
    "paginationMode": "ITERATION"
  }'
```

Next page: repeat the same body and add `"iterationNextToken": "<token from the previous response>"`.

Fields we request (all verified to be accepted by the API on 2026-11-27):

| Purpose | Fields |
|---|---|
| Identity and versioning | `publication-number`, `notice-identifier`, `notice-version`, `notice-type`, `form-type`, `publication-date`, `dispatch-date` |
| Text | `notice-title`, `title-proc`, `title-lot`, `description-proc`, `description-lot` |
| Buyer | `buyer-name`, `buyer-country` |
| Place | `place-of-performance-country-lot` |
| Classification | `main-classification-proc`, `main-classification-lot`, `classification-cpv` |
| Contract | `contract-nature`, `procedure-type`, `duration-period-value-lot`, `contract-duration-period-lot` |
| Value | `estimated-value-proc`, `estimated-value-lot`, `estimated-value-cur-lot`, `total-value` |
| Dates | `deadline-receipt-tender-date-lot`, `tender-validity-deadline-lot` |
| Criteria | `award-criterion-name-lot`, `award-criterion-type-lot`, `award-criterion-number-lot`, `award-criterion-description-lot`, `selection-criterion-description-lot` |
| Documents | `document-url-lot`, `links` |

Notes from probing the API:
- `award-criteria-name-lot` and `tender-validity-deadline-value` do not exist. The valid names are in the table. An unknown field returns a 400 that lists every supported field name.
- Not every notice has every field: fields without a value are simply missing from the notice object. Treat all fields as optional and validate the response with zod at the boundary.
- `description-proc` and `estimated-value-proc` were missing on a sample `cn-standard` notice. Fall back to the lot level fields.
- Full notice XML (`links.xml.MUL`) is fetched through `SafeFetch` with the TED host allowlist when the search fields are not enough.
- The 10k fields per page cap is fields requested x notices per page, so 25 fields allow at most 400 notices. With `limit` 100 up to 100 fields fit.
