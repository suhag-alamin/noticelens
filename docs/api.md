# NoticeLens: API

Base path `/api/v1`. JSON. Auth by session cookie plus a CSRF header on writes. OpenAPI served at `/api/docs` (disabled in prod, exported to `docs/openapi.json` in CI).
Workspace routes are `/api/v1/w/:workspaceId/...` and pass through `WorkspaceGuard`.
Pagination: cursor based, `?cursor=<opaque>&limit=20` (max 100), response `{ items, nextCursor }`.
Errors: `{ error: { code, message, requestId, details? } }`.

## Public (no auth)
| Method | Path | Notes |
|---|---|---|
| GET | `/health/live`, `/health/ready` | |
| GET | `/public/stats` | tenders ingested today and total, last run time. Cached 60 s. |
| GET | `/public/explore` | 20 newest IT tenders with summaries. Cached 5 min. |
| GET | `/public/quality` | latest accepted eval run metrics |
| POST | `/public/contact` | rate limited, honeypot field, Turnstile optional |

## Auth (Better Auth handler mounted at `/api/auth/*`)
Sign up, sign in (email, Google), sign out, verify email, forgot and reset password, 2FA enable, verify and disable, sessions list and revoke. Custom routes:
| POST | `/me/export` | queue a data export, email a link |
| DELETE | `/me` | soft delete account (re-auth required) |
| GET | `/me` | user + memberships. `401` without a session, `403 EMAIL_NOT_VERIFIED`, `403 TWO_FACTOR_REQUIRED` while a second factor is pending |
| GET | `/csrf` | sets the `tl_csrf` cookie and returns `{ csrfToken }`. Send it back in `x-csrf-token` on every non-safe request |
| GET | `/admin/me` | platform admin check: `is_platform_admin` and a 2FA verified session. `403 FORBIDDEN` otherwise, `403 TWO_FACTOR_REQUIRED` when the second factor is missing |

Better Auth answers with its own body (`{ code, message }`) under `/api/auth/*`. Notable codes: `INVALID_EMAIL_OR_PASSWORD` (401), `ACCOUNT_LOCKED` (429 with `Retry-After`), `PASSWORD_BREACHED` (400), `SESSION_EXPIRED` (401), `SERVICE_UNAVAILABLE` (503 when Redis is down: sign in fails closed). Requests blocked by CSRF or the per-IP limit use the API envelope (`FORBIDDEN`, `RATE_LIMITED`). Sessions: `GET /api/auth/list-sessions`, `POST /api/auth/revoke-session`, `POST /api/auth/revoke-sessions` (sign out everywhere). A step-up uses `POST /api/auth/two-factor/verify-totp` with an existing session.

## Workspaces and members
All `/w/:workspaceId/...` routes pass through `WorkspaceGuard`: a caller who is not a member of the workspace, a malformed id and a soft deleted workspace all return `404 NOT_FOUND` with the same message, so existence is not leaked. A member below the route's minimum role gets `403 FORBIDDEN`. The workspace always comes from the path, never from a request body. Lists use `?cursor=&limit=` (default 20, max 100) and return `{ items, nextCursor }`.

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/workspaces` | any verified user | Body `{ name, country, teamSize }`. Creates the workspace, an owner membership and a free subscription. 201. |
| GET | `/w/:id` | viewer | `{ id, name, slug, country, teamSize, plan, role, createdAt }` |
| PATCH | `/w/:id` | admin | Partial `{ name, country, teamSize }` |
| DELETE | `/w/:id` | owner | Soft delete (`deleted_at`). 204. |
| GET | `/w/:id/members` | viewer | Active members only. |
| PATCH | `/w/:id/members/:userId` | admin | Body `{ role }`. Only an owner may grant or change `owner`. The last owner cannot be demoted (409). 204. |
| DELETE | `/w/:id/members/:userId` | admin, or any member for themselves | An owner cannot be removed by someone else (403). The last owner cannot leave (409). 204. |
| GET | `/w/:id/invites` | admin | Pending invites. |
| POST | `/w/:id/invites` | admin | Body `{ email, role }` with role `admin`, `member` or `viewer`. Replaces an earlier pending invite for the same email. `402 PLAN_LIMIT_REACHED` when members plus pending invites reach the plan's seats (a re-invite of the same email does not count twice). 409 if already a member. |
| DELETE | `/w/:id/invites/:inviteId` | admin | Revokes by deleting the row. 204. |
| GET | `/invites/:token` | public, IP rate limited | `{ workspaceName, inviterName, email, role, expiresAt }` or `400 INVITE_INVALID`. |
| POST | `/invites/:token/accept` | signed in, invited email only | Returns the workspace. A used, expired, revoked or wrong-email token is `400 INVITE_INVALID`. |
| GET | `/admin/audit?actor=&action=&from=&to=&cursor=&limit=` | platform admin plus 2FA | `{ items: [{ id, at, actor, action, target, ip }], nextCursor }`, newest first. `actor` matches a user id or email. |

Invite tokens are 32 random bytes (base64url), stored as a sha256 hex hash, valid for 7 days and single use. The email contains `APP_URL/invite/<token>`.

Audit actions written by these routes: `workspace.created|updated|deleted`, `member.role_changed|removed|left`, `invite.created|revoked|accepted`.

## Billing
| Method | Path | Notes |
|---|---|---|
| GET | `/w/:id/billing` | viewer. `{ plan, planName, priceCents, status, currentPeriodEnd, cancelAtPeriodEnd, hasCustomer, seats: { used, limit }, usage: [{ metric, used, limit, periodStart }] }`. `limit: null` means unlimited. |
| POST | `/w/:id/billing/checkout` | owner. Body `{ planCode: 'pro' \| 'team' }`. Returns `{ url }` for Stripe Checkout. 409 if the workspace already has a subscription. |
| POST | `/w/:id/billing/portal` | owner. Returns `{ url }` for the Customer Portal. 409 before the first checkout. |
| POST | `/webhooks/stripe` | No session. Raw body, `stripe-signature` header. 400 `INVALID_SIGNATURE` for a bad or stale signature, 200 otherwise. |

Over a plan limit, entitled routes answer `402` with `{ error: { code: 'PLAN_LIMIT_REACHED', details: { metric, limit, upgradeUrl } } }`.

## Profiles
| POST | `/w/:id/files` | member. Multipart field `file`. PDF or DOCX by magic bytes, 10 MB. Returns `{ id, originalName, mime, sizeBytes, sha256, createdAt }`. 422 `UPLOAD_INVALID`, 429 after 10 uploads per user per hour. |
| GET | `/w/:id/files/:fileId/url` | member. `{ url, expiresInSeconds: 300 }`. |
| POST | `/w/:id/profiles/extract` | member. `{ fileId }` or `{ text }` (50 to 40000 characters), not both. 202 `{ jobId }`. The job key is derived from the workspace and the content hash, so the same input returns the same job. 20 per minute per user. |
| GET | `/w/:id/jobs/:jobId` | member. `{ jobId, status: queued\|running\|completed\|failed, result, error: { code, message } }`. `result` is the extraction. Read from the BullMQ job (ADR-036), so it expires after about an hour. 404 for a job of another workspace. Failure codes: `TOO_MANY_PAGES`, `EMPTY`, `UNREADABLE`, `TIMEOUT`, `FILE_NOT_FOUND`, `EXTRACTION_FAILED`, `LLM_UNAVAILABLE`. |
| POST | `/w/:id/profiles` | member. `{ name, fields, preferences, sourceFileId? }`. Creates version 1 and queues `profile.embed` through the outbox. 402 `PLAN_LIMIT_REACHED` with `metric: 'profiles'`. |
| GET | `/w/:id/profiles`, `/w/:id/profiles/:pid` | viewer. Active profiles with the current version flattened and the version history. |
| PUT | `/w/:id/profiles/:pid` | member. Same body plus `expectedVersion`. Creates the next version, 409 `CONFLICT_STALE` when it is not the latest. |
| DELETE | `/w/:id/profiles/:pid` | member. Soft (active=false). Frees the plan slot. |

## Tenders and matches
| GET | `/w/:id/tenders` | viewer. Feed of the profile's current matches, open tenders only. Query: `profileId` (required), `minScore`, `country` (comma list), `cpv` (comma list of 2 to 8 digit prefixes), `valueMin`, `valueMax` (EUR, tenders without a EUR value are excluded when set), `deadlineBefore` (ISO datetime), `status` (default hides `dismissed`), `q`, `mode=keyword|semantic`, `sort=score|deadline|published`, `cursor`, `limit` (default 20, max 100). Keyword mode uses `websearch_to_tsquery('english', q)`. Semantic mode embeds `q` and orders the profile's matches by best chunk similarity (ignores `sort`, offset cursor, at most 200 results, 503 `LLM_UNAVAILABLE` when the embedding model cannot load). Returns `{ items: [{ tender, match }], nextCursor }`. |
| GET | `/w/:id/tenders/:tenderId` | viewer. Query `profileId`. Returns the current version (English and original text, passages, summary, requirements with `passageId`), the match for the profile with breakdown and judge reasons, the checklist (`checklistStatus` ready, pending or none), the cached bid assist, `bidAssistPending` and the pipeline item with the decision if saved. Opening it queues the summary when it is missing (outbox, deduped) and the checklist once per profile version x tender version. 404 for an unknown id. Progress arrives on `/w/:id/events` as a `tender` event. |
| PATCH | `/w/:id/matches/:matchId` | member. `{ status }` seen, saved, dismissed. `seen` only applies to a `new` or `dismissed` match. Returns `{ status }`. |
| POST | `/w/:id/matches/:matchId/feedback` | member. `{ vote: 1 or -1, comment? }`, one vote per user (replaced on repeat), 204. |
| GET | `/w/:id/tenders/:tenderId/similar` | viewer. Top 5 open tenders closest to the mean chunk embedding of the tender, excluding itself, expired, archived and not yet embedded ones. Returns `[{ tender, similarity }]`. |
| POST | `/w/:id/tenders/:tenderId/bid-assist` | member. `{ profileId }`. Returns 200 `{ status: 'ready', result }` for a cached result (no entitlement used) or `{ status: 'queued', jobId }`. A new run checks the `bid_assist` entitlement first (402 `PLAN_LIMIT_REACHED`) and counts when it is queued, with no refund when the job fails. A repeat while the job is queued returns the same `jobId` without counting. The result arrives as a `tender` event with kind `bid_assist`. |

## Chat (Ask this tender)
| POST | `/w/:id/tenders/:tenderId/chat` | member. `{ threadId?, message }` (message 1 to 2000 characters) returns `text/event-stream`. Errors before the stream starts are normal JSON errors: 404 unknown tender or thread, 429 `RATE_LIMITED` with `Retry-After` (per user and workspace, `CHAT_QUESTIONS_PER_MINUTE`), 402 `PLAN_LIMIT_REACHED` (`chat_questions`), 503 `LLM_UNAVAILABLE`. A thread belongs to the user who started it. |
SSE events, in order: `meta {threadId, messageId}`, `token {text}` (many), `citation {n, chunkId, quote, section}` (after the last token, only for markers that map to a chunk of the prompt), `done {refused, usage}`. `error {code, message}` replaces `done` when the stream fails after it started. A `: ping` comment is sent every 15 s. A refused answer carries one `token` with the refusal text and no citations. When the client disconnects the provider stream is cancelled and no assistant message is stored.
| GET | `/w/:id/chat/threads/:threadId` | viewer. The caller's own thread: `{ id, tenderId, messages: [{ id, role, text, citations: [{ n, passageId, quote, section }], refused }] }`. 404 for anyone else's thread. |

## Pipeline
Writes (create, move, comments, decision) need a plan with the `pipeline` feature and answer 402 `PLAN_LIMIT_REACHED` on Free. Reads stay open. Stages are `watching`, `qualifying`, `preparing`, `submitted`, `won`, `lost`, `no_bid`.
| GET | `/w/:id/pipeline` | viewer. Flat list ordered by stage and position: `{ id, tenderId, profileId, stage, position, version, assignee, title, buyerName, deadline, score, decision, commentCount }`. Query `assigneeId` filters. `score` is the profile's final score when a match exists. |
| POST | `/w/:id/pipeline` | member. `{ tenderId, profileId?, stage? }` (idempotent on tenderId, returns the existing item). A new item goes to the end of its stage and writes one `created` event, also when two saves race. |
| PATCH | `/w/:id/pipeline/:itemId` | member. `{ version, stage?, afterId?, beforeId?, assigneeId? }` with at least one change. `afterId` is the card that ends up above, `beforeId` the card that ends up below, both in the target stage; with neither, a stage change goes to the end of the column. Positions are fractional (midpoint) and the column is renumbered when the gap falls below 1e-6. The assignee must be a workspace member (422 otherwise). The update is `where id and version = $v`, so of two concurrent calls with the same version one answers 200 with the board item and the other 409 `CONFLICT_STALE` with `details { currentVersion, updatedBy }` (the name of the last actor). Writes `stage_changed`, `moved` or `assigned` events and notifies a new assignee other than the actor. |
| GET | `/w/:id/pipeline/:itemId/events` | viewer. History for the Activity tab: events and comments merged, oldest first, at most the latest 200 of each. Items: `{ id, kind (created, stage_changed, moved, assigned, comment), actor, at, from, to, assignee, body, mentions }`. |
| GET, POST | `/w/:id/pipeline/:itemId/comments` | GET viewer, POST member. `{ body }` (1 to 5000 characters, plain text). `@handle` is the lowercased part of a member's email before the `@`; unknown handles, the author and non members are ignored, repeats count once. Each mentioned member gets a `mention` notification. |
| PUT | `/w/:id/pipeline/:itemId/decision` | member. `{ decision: bid|maybe|no_bid, reason }`, upserts `bid_decisions` and keeps `ai_recommendation`. |

## Alerts, notifications, insights
| GET, POST, PATCH, DELETE | `/w/:id/alerts[/:alertId]` | plan limit on count |
| GET | `/w/:id/alerts/preview` | what tomorrow's digest would contain |
| GET | `/unsubscribe/:token` | public, signed token |
| GET | `/w/:id/notifications` | viewer. The caller's own notifications, newest first. Query `cursor`, `limit` (default 30, max 100). Returns `{ items: [{ id, kind (match_high, deadline, assigned, mention), title, body, href, at, isRead }], nextCursor, unreadCount }`. |
| POST | `/w/:id/notifications/read` | viewer. `{ ids? }`, empty means all of the caller's. Other users' ids are ignored. Returns `{ unreadCount }`. |
| GET | `/w/:id/events` | SSE stream for notifications and job progress. Event `job` with `{ type: 'job', workspaceId, job: JobStatusDto }`. Event `tender` for summary and checklist progress. Event `pipeline` with `{ type: 'pipeline', workspaceId, itemId, version, actorId, kind }` after every card change or comment. Event `notification` with `{ type: 'notification', workspaceId, userId, notificationId, kind }`, delivered only to the stream of `userId`. A `: ping` comment every 15 s. Published through Redis channel `ws.{workspaceId}.events` after the database commit, by whichever API instance handled the request, and received by every instance. |
| GET | `/w/:id/insights?metric=...&from=&to=` | from materialized views |

## Admin (`is_platform_admin` + 2FA)
| GET | `/admin/overview` |
| GET | `/admin/ingest/runs?cursor=&limit=` runs with counts and window, newest first |
| GET | `/admin/ingest/failures?state=open|dead_lettered|resolved&cursor=&limit=` |
| GET | `/admin/ingest/health` source status, watermark, last run, open and dead lettered failures, next run |
| GET | `/admin/ingest/pipeline` counts of current notice versions per `pipeline_state` (fetched, translated, embedded, summarized, matched, failed) and `withSummary`, the number that hold an AI summary |
| POST | `/admin/ingest/backfill` `{ from, to }` (YYYY-MM-DD, at most 30 days, not in the future). 202, queues one `ingest.backfill` job that runs one window per day |
| POST | `/admin/ingest/failures/:id/retry` 202. 404 unknown, 409 already resolved, 422 stage not retryable yet |
| GET | `/admin/ai/usage?from=&to=&groupBy=task|provider|workspace` |
| GET | `/admin/eval/queue?profileKey=` next unlabeled item |
| PUT | `/admin/eval/labels` `{ tenderVersionId, profileKey, label, reason }` |
| GET | `/admin/eval/datasets/:version/export` |
| POST | `/admin/eval/runs` `{ mode }`, GET `/admin/eval/runs`, `/admin/eval/runs/:id`, `/admin/eval/compare?a=&b=` |
| GET | `/admin/users`, `/admin/workspaces`, PATCH `/admin/users/:id` (disable) |
| GET | `/admin/audit?actor=&action=&from=&to=` |

## Error codes (packages/shared/errors.ts)
`UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, VALIDATION_FAILED, CONFLICT_STALE, PLAN_LIMIT_REACHED, RATE_LIMITED, LLM_UNAVAILABLE, UPLOAD_INVALID, INVITE_INVALID, EMAIL_NOT_VERIFIED, TWO_FACTOR_REQUIRED, INTERNAL`.
