# CLAUDE.md

Guidance for AI coding assistants working in this repository. I use Claude Code as an implementation helper; architecture, data model, security and evaluation decisions are mine and recorded in `docs/decisions.md`.

## Project

NoticeLens: a multi-tenant SaaS that matches EU public tenders (TED) to company profiles. Next.js 16 web, NestJS 12 API and worker, PostgreSQL 18 + pgvector, Redis + BullMQ, LLM gateway over Gemini and Groq.

## Read first

- `docs/product.md` for features and requirement IDs
- `docs/architecture.md`, `docs/data-model.md`, `db/schema.sql`
- The doc for the area you change: `api.md`, `ai.md`, `security.md`, `testing.md`, `design.md`
- `docs/decisions.md` before proposing a different approach. Do not change a decision without asking.

## Rules

1. Tenant data only through the RLS-scoped client (`withWorkspace`). Never use the base Prisma client for tenant tables, never add `BYPASSRLS`.
2. Every model call goes through `packages/llm`. No provider SDK imports in apps.
3. Tests never call real LLMs, TED, Stripe or email. Use the fake provider, cassettes, recorded fixtures, Mailpit and stripe-cli.
4. Jobs are idempotent with deterministic job keys. Multi-step work goes through the outbox.
5. zod validates every input and every LLM output. Shared schemas live in `packages/shared`.
6. Untrusted text (tender notices, uploads) enters prompts only inside `<document>` blocks. Model output is rendered as text or sanitized markdown.
7. Secrets only from env through the config module. Never log secrets, tokens, profile text or chat content.
8. Strict TypeScript: no `any` or `@ts-ignore` without a comment explaining why.
9. Colors and spacing come from the tokens in `apps/web/app/globals.css`. No raw hex values in components.
10. Check current library docs before using an API you are not sure about.
11. Don't add unnecessary comments or console logs. Use `pnpm lint` to find them.


## Workflow

- Propose a short plan first. Wait for approval on anything touching the schema, auth, RLS, billing or a recorded decision.
- Tests first for domain logic and integration code. A bug fix starts with a failing test.
- Run `pnpm lint && pnpm typecheck && pnpm test` (and `pnpm test:int` when database code changes) before finishing.
- Keep docs in step with the code: if the implementation differs from a doc, update the doc in the same commit.
- Small commits, Conventional Commits.

## Commands

```
pnpm dev                 # dev stack and all apps
pnpm lint | typecheck | test | test:int | test:e2e
pnpm db:migrate | db:seed | db:reset
pnpm eval --mode replay|live
```
