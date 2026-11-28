# TenderLens: product

### One line
TenderLens finds the EU public contracts your company can actually win, explains them in plain English, and helps your team decide to bid.

### Problem
- EU public buyers publish thousands of notices a week on TED (Tenders Electronic Daily), in 24 languages.
- Small companies (agencies, IT consultancies, engineering firms) miss relevant contracts because notices are long, multilingual and badly categorized. CPV codes alone are too coarse.
- Reading one notice properly takes 20 to 40 minutes. Deciding bid or no-bid takes longer.

### Users
- **Bid manager** at a 5 to 50 person company: checks new tenders daily, prepares bids.
- **Founder or owner**: makes the bid/no-bid call, wants a short summary and the risks.
- **Teammate**: assigned to a tender, adds notes, tracks deadlines.
- **Platform admin (me)**: monitors ingestion, AI usage, quality, and users.

### Real data
- Source: the official TED Search API v3 (`POST https://api.ted.europa.eu/v3/notices/search`). Anonymous, no API key. Published notices only.
- Scope at launch: CPV divisions 72 (IT services), 48 (software), 79 (business services), 71 (architecture and engineering), all EU/EEA countries, last 90 days. This keeps volume around a few thousand notices and fits one VPS.
- Notice full text and documents: the TED notice XML and HTML via TED direct links. Buyer document portals (external links) are not crawled. They are shown as links only.

### Feature list

#### Public site
1. Home: hero with product screenshot, the problem in numbers, how it works (3 steps), feature grid, live "tenders ingested today" counter (real), quality score card, pricing teaser, FAQ, footer.
2. Features page: one section per feature with screenshots.
3. Pricing: Free / Pro / Team plans, comparison table, "Demo billing, Stripe test mode" notice, FAQ.
4. Quality page (public): latest eval run metrics, dataset description, labeling rubric, methodology, history chart, link to the dataset in the repo.
5. Explore (public, no login): browse the 20 newest tenders in IT services with AI summaries. Lets a recruiter see the product without signing up.
6. About, Blog (MDX, 2 launch posts: "How TenderLens works" and "Evaluating tender matching with 200 hand-labeled notices"), Docs (getting started, matching explained, FAQ), Contact form.
7. Legal: Privacy, Terms, Imprint (Impressum), Cookie notice.

#### Auth and onboarding
8. Sign up, log in (email + Google), verify email, forgot and reset password, 2FA setup and challenge, accept invite.
9. Onboarding wizard (4 steps):
   1. Create workspace (name, country, team size).
   2. Company profile: upload a capability statement PDF or paste a description. AI extracts services, sectors, technologies, certifications, past clients, typical contract size, and preferred countries. The user edits the result.
   3. Preferences: countries, languages, min and max contract value, CPV codes (pre-filled by AI, editable).
   4. Alerts: daily digest on or off, time of day.
   It finishes with "Your first matches" (the match job runs immediately).

#### App
10. Dashboard: today's new matches, deadlines in the next 14 days, pipeline summary (count per stage), team activity feed, usage vs plan.
11. Tender feed: list of matched tenders with fit score (0 to 100), short reason, buyer, country flag, value, deadline countdown, language. Filters: profile, score range, country, CPV, value, deadline, procedure type, status (new, seen, saved, dismissed). Sort by score, deadline or published date. Full-text and semantic search box. Infinite scroll with cursor pagination.
12. Tender detail:
    - Header: title (English translation, original toggle), buyer, country, value, deadline countdown, procedure, lots, link to TED.
    - Fit panel: score breakdown (semantic similarity, CPV match, country, value range, keyword hits) and AI reasons with quotes from the notice.
    - AI summary: what they want, scope, duration, key dates, award criteria, eligibility.
    - Requirements checklist: extracted requirements, each marked met, unclear or not met against the company profile, with the source sentence.
    - Bid/no-bid assistant: recommendation (bid, maybe, no-bid), strengths, gaps, risks, estimated effort. The user records the final decision and a reason.
    - Ask this tender: chat with RAG over the notice text, with citations that highlight the source passage. Suggested questions.
    - Notes and comments (team), assignee, stage, activity history.
    - Similar tenders (vector similarity) and past awards from the same buyer (if in the data).
13. Pipeline: kanban board with stages Watching, Qualifying, Preparing, Submitted, Won, Lost, No-bid. Drag and drop, assignee avatars, deadline badges, a filter by assignee. Stage changes write activity events.
14. Alerts: list of saved searches and profiles with alert settings, digest preview, delivery history.
15. Insights: charts over ingested data, filtered by the user's CPV and countries: notices per week, top buyers, top countries, value distribution, procedure types, average days to deadline.
16. Company profiles: multiple profiles per workspace (for example "Web development" and "Data consulting"), each with its own embedding and preferences. Versioned: editing creates a new version and re-runs matching.
17. Notifications: in-app list (new high-score match, deadline in 3 days, assigned to you, comment mention). Read and unread.
18. Settings: workspace (name, logo), members and invites, roles, billing (plan, usage, invoices via Stripe portal), notifications, security (password, 2FA, sessions, sign out everywhere), data (export, delete workspace).

#### Admin (platform admin only)
19. Admin overview: users, workspaces, active subscriptions (test), tenders ingested, queue health, error rate.
20. Ingestion: run history (started, finished, fetched, new, updated, failed), failed items with error and a retry button, a manual backfill form (date range), and source health.
21. AI usage: calls per task and provider, tokens, latency p50/p95, cache hit rate, failovers, estimated cost, top workspaces by usage.
22. Eval and labeling:
    - Labeling tool: shows a notice and a company profile side by side, buttons Relevant / Not relevant / Unsure, a reason field, keyboard shortcuts (1, 2, 3, n), progress bar.
    - Datasets: the labeled set with stats and an export to `eval/datasets/*.jsonl`.
    - Runs: list of eval runs (commit, prompt version, model, date, mode), metrics, compare two runs side by side, per-item drill-down of failures.
23. Users and workspaces: search, view, disable user, impersonate in read-only mode (audited).
24. Audit log viewer with filters.

### Plans
| | Free | Pro (EUR 29/mo, test) | Team (EUR 79/mo, test) |
|---|---|---|---|
| Company profiles | 1 | 3 | 10 |
| Seats | 1 | 3 | 10 |
| Alerts | 3 | unlimited | unlimited |
| Ask this tender | 10 questions/day | 100/day | 300/day |
| Bid/no-bid assistant | 3/month | unlimited | unlimited |
| Pipeline and team notes | no | yes | yes |
| Insights | basic | full | full |

### Out of scope (v1)
Bid document writing, submission to buyer portals, crawling external buyer document portals, non-TED national portals, mobile apps.

## Requirements

IDs are referenced in tests (`describe('FR-ING-02 ...')`) and in the prompts.

#### Functional

##### Ingestion (ING)
- FR-ING-01 Every hour, fetch notices published since the last successful watermark for the configured CPV and country scope, using TED Search API v3 with ITERATION pagination.
- FR-ING-02 Ingestion is idempotent: re-running any time window creates no duplicates. The key is the TED publication number. Changed notices (corrigenda) create a new version and keep history.
- FR-ING-03 Each notice is normalized into: title (original language), description, buyer (name, country, city), CPV codes, NUTS codes, estimated value and currency, procedure type, notice type, publication date, deadline, lots, TED URL, document URLs, original language.
- FR-ING-04 Each new notice version goes through the enrichment pipeline: detect language, translate title and description to English (if not English), chunk, embed, summarize, extract requirements. Each stage is a separate job and can be retried alone.
- FR-ING-05 Backfill: an admin can enqueue a date range. Backfill is chunked by day and rate-limited.
- FR-ING-06 Failures are recorded per notice and stage with the error. After 5 attempts a job goes to a dead-letter state and appears in the admin ingestion page with a retry button.
- FR-ING-07 Notices not saved by any workspace and with a deadline more than 60 days in the past are archived (embeddings and chunks deleted, metadata kept).

##### Profiles (PRF)
- FR-PRF-01 A user can create a company profile from an uploaded PDF/DOCX or pasted text. AI extracts structured fields. The user reviews and edits before saving.
- FR-PRF-02 Editing a profile creates a new version. The profile embedding is recomputed and matching re-runs for open tenders.
- FR-PRF-03 Plan limits on the number of profiles are enforced.

##### Matching (MAT)
- FR-MAT-01 For each profile, compute a fit score 0 to 100 for every open tender in scope, combining: semantic similarity (profile vs tender chunks), CPV overlap, country preference, value range, and keyword hits. Weights live in config and are versioned.
- FR-MAT-02 Tenders above the candidate threshold get an LLM judgement (relevant yes/no with confidence and 2 to 4 reasons quoting the notice). The final score blends both. LLM judgements are cached per (profile version, tender version, prompt version).
- FR-MAT-03 New tenders are matched against all active profiles within 15 minutes of ingestion.
- FR-MAT-04 Users can mark a match as dismissed, and give thumbs up or down. Feedback is stored for future evaluation.

##### Tender detail and AI (TDR)
- FR-TDR-01 Show the English summary, requirements checklist and fit breakdown. Each AI claim links to its source passage.
- FR-TDR-02 Ask this tender: RAG chat restricted to that tender's chunks. Answers include citations. If the answer is not in the notice, the assistant says so.
- FR-TDR-03 Bid/no-bid assistant produces a structured recommendation against the selected profile. The user records the final decision.
- FR-TDR-04 Similar tenders: top 5 by vector similarity, excluding expired.

##### Pipeline and collaboration (PIP)
- FR-PIP-01 Save a tender to the pipeline with a stage, assignee, and notes. Stage changes are recorded.
- FR-PIP-02 Concurrent edits: two users moving the same card see a conflict message instead of silently overwriting (optimistic concurrency with a `version` column).
- FR-PIP-03 Comments support @mentions, which create notifications.

##### Alerts and notifications (ALR)
- FR-ALR-01 Daily email digest per user at their chosen local time, with new matches above their threshold. No email if there is nothing new.
- FR-ALR-02 Deadline reminders 7 and 2 days before the deadline for saved tenders.
- FR-ALR-03 Each digest is sent exactly once per user per day, even if the worker restarts (idempotency key `digest:{userId}:{date}`).
- FR-ALR-04 Every email has a one-click unsubscribe link.

##### Insights (INS)
- FR-INS-01 Charts from materialized views refreshed hourly: notices per week, top buyers, countries, value distribution, procedure types.

##### Evaluation (EVL)
- FR-EVL-01 Admin labeling tool for (tender, profile) pairs with label, reason, labeler and timestamp.
- FR-EVL-02 Eval runner computes precision, recall, F1 at the default threshold, precision@10 per profile, summary faithfulness (LLM judge plus 30 hand-checked), requirement extraction accuracy (on 30 hand-annotated notices), translation spot check (20 notices), cost and latency.
- FR-EVL-03 Each run records commit SHA, prompt versions, model names, weights version, dataset version, mode (replay or live). Two runs can be compared.
- FR-EVL-04 CI fails if match F1 drops more than 0.03 below the last accepted baseline, or if faithfulness drops below the gate.
- FR-EVL-05 The public Quality page shows the latest accepted run.

##### Platform (PLT)
Auth, workspaces, billing, admin, audit and security per `docs/`.

#### Non-functional
| ID | Requirement | Target |
|---|---|---|
| NFR-01 | API read latency (feed, detail) | p95 < 300 ms at 50 RPS on the VPS |
| NFR-02 | Semantic search latency | p95 < 500 ms |
| NFR-03 | Chat first token | p95 < 3 s (provider dependent, measured) |
| NFR-04 | Ingestion to matched | < 15 min for 95% of notices |
| NFR-05 | Availability | 99% monthly, measured by external uptime monitor (single VPS, honest) |
| NFR-06 | Data isolation | 0 cross-workspace rows in the RLS suite |
| NFR-07 | No duplicates | 0 duplicate notices after replaying 3 days of ingestion twice |
| NFR-08 | Job durability | 0 lost jobs when a worker is killed mid-run (chaos test) |
| NFR-09 | Accessibility | WCAG 2.2 AA on all pages, axe checks in Playwright |
| NFR-10 | Performance (web) | Lighthouse 90+ on Home, Pricing, Explore |
| NFR-11 | Cost | $0 LLM spend, $0 hosting (Oracle Always Free), under $30/year on the fallback VPS |
| NFR-12 | Security | headers grade A, ZAP baseline no high findings |
