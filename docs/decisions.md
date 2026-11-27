# TenderLens: decisions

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

Limits checked 2026-11-27. Groq values come from the public docs page https://console.groq.com/docs/rate-limits (free plan, applied per organization, per model). Google no longer publishes per-model free-tier numbers: https://ai.google.dev/gemini-api/docs/rate-limits says the active limits are only shown in AI Studio (https://aistudio.google.com/rate-limit) and are "not guaranteed". Gemini cells marked "AI Studio" must be read by hand from the console before the token buckets are set. Gemini limits are per project and the daily quota resets at midnight Pacific time. Groq's reset time is not stated on the docs page (a third-party source says midnight UTC).

| Provider | Model | Free tier | RPM | TPM | RPD | TPD | Checked |
|---|---|---|---|---|---|---|---|
| Gemini | `gemini-3.5-flash-lite` (stable) | Yes | AI Studio | AI Studio | AI Studio | none | 2026-11-27 |
| Gemini | `gemini-3.8-flash` (stable) | Yes | AI Studio | AI Studio | AI Studio | none | 2026-11-27 |
| Gemini | `gemini-4-hydrogen` (stable, Nov 2026) | Yes | AI Studio | AI Studio | AI Studio | none | 2026-11-27 |
| Gemini | `gemini-3.1-flash-lite` (stable) | Yes | AI Studio | AI Studio | AI Studio | none | 2026-11-27 |
| Groq | `openai/gpt-oss-120b` (production) | Yes | 30 | 8K | 1K | 200K | 2026-11-27 |
| Groq | `openai/gpt-oss-20b` (production) | Yes | 30 | 8K | 1K | 200K | 2026-11-27 |
| Groq | `qwen/qwen3.8-27b` (preview, may be discontinued) | Yes | 30 | 8K | 1K | 200K | 2026-11-27 |

Notes:
- Gemini free tier is "free of charge" input and output for the models above, and content is used to improve Google's products (stated in the privacy policy, see `docs/security.md`). Third-party blogs report numbers as low as 5 RPM and 20 RPD for Flash class models and 15 RPM and 500 RPD for Flash-Lite. These are not from Google and are not used here.
- Groq free TPM is 8K and counts input plus output tokens. A request larger than about 8K tokens is rejected even as the first call of the day. Keep prompts for Groq calls under about 6K tokens (chunk long notices) and set `maxOutputTokens` accordingly. The Groq llama models are no longer on the free plan table (Llama 3.3 70B and 3.1 8B are listed as enterprise only).
- Groq limits are listed per model, so the fallback and the judge can use different models if one bucket becomes the bottleneck.

Proposed model config (to confirm after reading AI Studio):

| Variable | Proposed value | Why |
|---|---|---|
| `LLM_PRIMARY_MODEL` | `gemini-3.5-flash-lite` | Stable, free, built for high throughput, which matters most for the 1,500 to 2,400 background calls per day. Switch interactive chat to `gemini-3.8-flash` if AI Studio shows a usable RPD for it. |
| `LLM_FALLBACK_MODEL` | `openai/gpt-oss-120b` | Production status on Groq, strongest free Groq model, 1K RPD. |
| `LLM_JUDGE_MODEL` | `openai/gpt-oss-120b` | Different provider and model family from the primary generator, which the faithfulness check needs. When the fallback is active it is the same model as the generator. The nightly eval pins the primary so this does not happen there. Use `openai/gpt-oss-20b` if the 120b bucket is the bottleneck. |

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
- **Consequences:** One extra table and loop. A chaos test kills the worker between commit and enqueue.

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

### ADR-017: One Hetzner VPS in the EU
- **Context:** EU data residency for EU users, and a low budget.
- **Decision:** One Hetzner VPS (4 vCPU / 8 GB) in an EU region. Price to confirm when ordering.
- **Consequences:** Capacity limits are documented in `docs/architecture.md`.

### ADR-018: Optimistic locking for pipeline edits
- **Context:** Team members move the same cards.
- **Decision:** A `version` column. An update with a stale version returns 409 and the UI refetches.
- **Alternatives:** Last write wins (silent data loss); row locks (held across user think-time).
- **Consequences:** Conflicts become visible and are rare in practice.
