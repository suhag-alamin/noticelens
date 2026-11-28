# TenderLens: design

Tokens: `apps/web/app/globals.css` (Tailwind v4 `@theme`, light and dark). Logo: `design/logo/`.

## Brand
- Personality: calm, precise, trustworthy. A tool for people who read contracts. Not playful.
- Logo: a lens (circle) over two document lines, with a small gold glint. Reads as "look closer at documents". Works at 16 px.
- Colors:
  - Ink `#0E1B33` (text, dark surfaces)
  - Primary cobalt `#2450D3` (actions, links, focus)
  - Gold `#E8A900` (decoration only, never text on white)
  - Surface `#F6F7FB`, raised `#FFFFFF`, border `#E3E7EF`, strong border `#64748B`
  - Score scale: high `#047857`, mid `#9A5B00`, low `#64748B`
  - Danger `#B42318`
  All text pairs pass WCAG AA (checked by the Playwright axe test).
- Type: Geist (UI and headings), Geist Mono (numbers, codes, CPV). Base 15 px, line height 1.55. Scale 12 / 13 / 15 / 18 / 22 / 28 / 40 / 56.
- Shape: radius 8 (controls), 12 (cards), 999 (pills). Shadows only on overlays.
- Density: tables and feed rows are compact (44 px rows). Touch targets stay 44 px.
- Icons: Lucide, 1.5 stroke.

## Layout system
- Marketing: max width 1200, 12-column grid, sections 96 px apart, header with logo, Features, Pricing, Quality, Explore, Blog, Log in, "Start free".
- App: left sidebar 240 px (logo, workspace switcher, nav: Dashboard, Tenders, Pipeline, Alerts, Insights, Profiles; bottom: Settings, plan badge, user menu). Top bar: global search (Cmd+K), notifications bell, profile selector. Content max width 1280.
- Mobile: sidebar becomes a bottom sheet menu. Feed rows stack. Pipeline columns scroll horizontally.

## Key components
ScoreBadge (0 to 100, color by band, tooltip with breakdown), DeadlineChip (days left, red under 3 days), CountryFlag + code, CpvTag (mono), TenderRow, FitBreakdown (horizontal bars), RequirementItem (met / unclear / not met icons), CitationChip `[1]`, PassageHighlight, KanbanCard, EmptyState (illustration + one action), PlanLimitBanner, AIBadge ("AI suggestion" with info tooltip), StatusPill, DataTable, StatTile, Chart (Recharts, tokens palette).

## States every screen must handle
Loading (skeletons, no spinners on full pages), empty (with a next action), error (message + retry + requestId), partial ("AI summary pending" while enrichment runs), plan limit, offline LLM ("AI is busy, showing cached results"), permission denied.

## Page specs
| # | Route | Layout and content | Mockup (`design/screens/`) |
|---|---|---|---|
| 1 | `/` Home | Hero: headline "Find the EU contracts you can actually win", sub line, 2 CTAs (Start free, Explore live tenders), product screenshot of the feed. Live strip: "1,284 tenders ingested today from TED" (real API stat). 3 steps: Describe your company, Get matched daily, Decide with AI. Feature grid (6). Quality card (F1, precision, dataset size, link). Pricing teaser. FAQ. Footer with legal links. | Home |
| 2 | `/features` | Alternating image and text sections per feature. | follows Home |
| 3 | `/pricing` | 3 plan cards (Pro highlighted), monthly price, limits list, comparison table, "Demo billing: Stripe test mode" notice, FAQ. | Pricing |
| 4 | `/quality` | Metric tiles, method, rubric, history line chart, failure examples, dataset link. | Quality |
| 5 | `/explore` | Public feed of 20 newest IT tenders with summaries, sign-up CTA on the detail click. | uses Feed rows |
| 6 | `/about`, `/blog`, `/blog/[slug]`, `/docs/*`, `/contact`, `/legal/*` | Standard content templates, max width 720 for reading. | follows Home |
| 7 | `/login`, `/signup` | Split layout: form left (Google button, email, password, links), right panel with the product promise and a quote of the metric. | Auth |
| 8 | `/verify-email`, `/forgot-password`, `/reset-password`, `/2fa`, `/invite/[token]` | Centered card variants of Auth. | Auth |
| 9 | `/onboarding` | Stepper (4 steps). Step 2: upload dropzone or paste, then an editable extracted profile with chips. | Onboarding |
| 10 | `/app` Dashboard | Stat tiles (new matches, closing in 14 days, in pipeline, won), "Top matches today" list, deadlines timeline, activity feed, usage bar. | Dashboard |
| 11 | `/app/tenders` | Filter rail left, results list (TenderRow), sort, search with keyword / semantic toggle, saved views. | Feed |
| 12 | `/app/tenders/[id]` | Title block, tabs: Overview (summary + fit breakdown + checklist), Ask (chat with citations, passage panel), Decide (bid/no-bid), Activity. Right rail: key facts, save to pipeline, assignee, similar tenders. | Tender detail |
| 13 | `/app/pipeline` | Kanban, 7 columns, card: title, buyer, score, deadline chip, assignee. Filter bar. | Pipeline |
| 14 | `/app/alerts` | Alert list, edit drawer, digest preview. | follows Settings |
| 15 | `/app/insights` | Filter bar, 4 to 6 charts in a grid. | Insights |
| 16 | `/app/profiles` | Profile cards, version history, edit form. | follows Onboarding step 2 |
| 17 | `/app/notifications` | List grouped by day. | follows Feed rows |
| 18 | `/app/settings/*` | Settings layout with side tabs: General, Members, Billing, Notifications, Security, Data. | Settings / Billing |
| 19 | `/admin` | Admin overview tiles + charts. | Admin |
| 20 | `/admin/ingestion` | Runs table, failures table with retry. | follows Admin |
| 21 | `/admin/ai` | Usage charts and tables. | follows Admin |
| 22 | `/admin/eval` | Labeling tool (notice left, profile right, big label buttons, shortcuts), runs table, compare view. | Labeling |
| 23 | `/admin/users`, `/admin/workspaces`, `/admin/audit` | DataTable templates. | follows Admin |

### Forcing states during development
Every page reads `?state=loading|empty|error|partial|limit|denied` and renders that state with mock data. It is enabled when `NODE_ENV` is not `production` or when `NEXT_PUBLIC_FORCE_STATES=1` at build time (the Playwright config sets it). The parameter is ignored in real production builds.

## Microcopy rules
- Plain English. Say what happened and what to do next.
- AI output is always labelled. Never "The AI thinks". Use "Suggested" and show the source.
- Numbers: EUR 120,000 (not 120k) in detail views, 120k in tables. Dates: 12 Dec 2026. Deadlines: "9 days left".
