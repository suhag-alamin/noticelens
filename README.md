# TenderLens

Find the EU public contracts your company can actually win.

TenderLens reads new public tenders from TED (Tenders Electronic Daily, the EU's official procurement journal), translates them into English, matches them to your company profile, and helps your team decide whether to bid, with every AI claim linked to its source sentence.

**Status:** in development.

## What it does
- Hourly, idempotent ingestion of real notices from the TED Search API
- Matching of tenders to company profiles: hybrid vector + keyword search, feature scoring, and an LLM check that must quote the notice
- English summaries, requirements checklists and bid/no-bid suggestions, grounded in the notice text
- "Ask this tender": chat with citations over the notice
- Team pipeline, daily email digests, deadline reminders, insights
- Multi-tenant workspaces with row-level security, Stripe billing in test mode, and an admin console
- Quality measured on 200 real notices labeled by hand

## Stack
Next.js 16, NestJS 12 (Fastify), PostgreSQL 18 + pgvector, Redis + BullMQ, Prisma, Better Auth, Gemini and Groq through an in-house LLM gateway, local multilingual embeddings, Stripe (test mode), Docker, nginx, GitHub Actions, Oracle Cloud (ARM).

## Documentation
| Doc | Contents |
|---|---|
| [Product](docs/product.md) | Users, features, pages, plans, requirements |
| [Architecture](docs/architecture.md) | Stack, system design, pipelines, billing, infrastructure, configuration |
| [Data model](docs/data-model.md) | ERD, tables, indexes, tenancy |
| [API](docs/api.md) | Endpoints, streaming events, error codes |
| [AI and evaluation](docs/ai.md) | LLM gateway, AI features, grounding, evaluation method |
| [Security](docs/security.md) | Auth, baseline controls, threat model |
| [Testing](docs/testing.md) | Test strategy, test plan, load and chaos tests |
| [Design](docs/design.md) | Brand, design system, page specs |
| [Decisions](docs/decisions.md) | Architecture decision records |

Reference schema: [`db/schema.sql`](db/schema.sql). Mockups: [`design/screens/`](design/screens/).

## Data source
Notice data comes from TED, published by the Publications Office of the European Union, through its public Search API.