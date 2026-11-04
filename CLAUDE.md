# CLAUDE.md

Guidance for AI agents and contributors working in this repository.

## Non-negotiable rule: every feature merged via PR must be documented AND tested — enforced by the pr-guard step of the CI

If a PR changes production source (`apps/*/src/**` or `packages/*/src/**`, excluding test files) it MUST also change:

1. at least one test file (`**/*.test.ts(x)`, `**/__tests__/**`, `**/e2e/**`), and
2. at least one documentation file (`docs/**`, any `CLAUDE.md`, any `README.md`, `odd/**`).

The pr-guard step of the `ci` job in `.github/workflows/ci.yml` runs `scripts/pr-guard` on every PR into `main` and fails it otherwise. CI does not run on PRs between feature branches (Actions minutes on a private repo), so before pushing any slice run locally: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build` and `pnpm test:integration` (with `pnpm db:test:up`); `pnpm --filter @acme/pr-guard check <base-branch>` checks the rule locally. Docs-only, test-only and tooling-only PRs pass. Do not weaken the rule; satisfy it. Details: `scripts/pr-guard/CLAUDE.md`.

## Vertical slices, local first

Every slice goes DB -> API -> UI and is complete when you can use it. It ships its local run instructions (README "Run locally") and is tried locally with `pnpm dev:local` before it reaches production. No horizontal layer phases (an API with no screen is not done).

## Product

Appointment scheduling for small service businesses (barbershops first), for the Argentine market. Owners manage staff, services and availability; barbers manage their own agenda; customers book slots. The business case and market evaluation live in `docs/evaluation-2026-11.md`.

**Fulbbo is a separate product.** This repository began as a whitelist copy of its skeleton (see `docs/adr/0001-base-from-fulbbo-whitelist-copy.md`). Never import, copy from, or reference Fulbbo code, branding, copy or data. If something looks useful there, re-implement it here.

## Stack

| Layer    | Technology                                            |
| -------- | ----------------------------------------------------- |
| Frontend | Next.js 15, React 19, TypeScript, TailwindCSS, shadcn |
| Backend  | tRPC v11, Drizzle ORM, PostgreSQL (Supabase)          |
| Auth     | Clerk (users + organizations)                         |
| Monorepo | Turbo + pnpm workspaces                               |
| Testing  | Vitest                                                |

Packages: `apps/nextjs`, `packages/api`, `packages/db`, `packages/ui`, `tooling/*`, `scripts/pr-guard`. The package scope is `@acme/*` on purpose (kept from the template; renaming it is one find-and-replace).

## Commands

```bash
pnpm install
pnpm dev:next            # Next.js dev server
pnpm build               # build everything
pnpm format / format:fix # prettier check / write
pnpm lint / lint:ws      # eslint / sherif (workspace consistency)
pnpm typecheck
pnpm test                # all Vitest suites
pnpm db:generate         # generate a SQL migration from the schema (db:push is banned)
pnpm db:test:up          # local Postgres for pnpm test:integration (db:test:down to stop)
pnpm db:studio
```

Local gate before every PR: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.

## Architecture: vertical slice + service layer

`packages/api` is a modular monolith. Each domain lives in `packages/api/src/modules/<domain>/`:

```
<domain>.router.ts       # thin tRPC procedures, delegates to the service
<domain>.service.ts      # business logic, factory function with DI
<domain>.repository.ts   # Drizzle queries only, no logic (optional when there is no persistence)
__tests__/               # router test (vi.hoisted) + service test (createTestService)
```

- No logic in routers. No Drizzle in services. No `db` import in services: dependencies arrive through the factory.
- Modules talk to each other through ports (interfaces defined by the consumer, implemented by the provider), never through internals.
- Reference slice: `modules/health/`.

## Multitenancy

The tenant is the **Account** (`kind` = `individual` barber who pays for themselves, or `shop` = an owner's Clerk organization billed per barber; see `docs/adr/0003-accounts-individual-and-shop.md`). Every table except `Account` carries `accountId` and every query is filtered by it. The account is resolved on the server from the Clerk session (`ctx.auth.userId` for individuals, `ctx.auth.orgId` for shops), never from client input. A missing filter is a data leak between businesses: treat it as a blocker in review.

## Auth and roles

Roles apply to shop accounts only (an individual barber owns their account and needs none). They come from Clerk organizations: `org:admin` = owner, `org:member` = barber. Policy lives in ONE place, `packages/api/src/auth/capabilities.ts` (`hasCapability(role, capability)`), enforced by `orgProcedure(capability)`. Never check roles ad hoc in a procedure.

## Conventions

- Code, identifiers, comments, docs and CLAUDE.md files in English. User-facing UI copy and `TRPCError` messages in neutral Spanish (Argentina).
- Zod schemas for table-bound input live next to the DB schema, not inline in routers.
- No `as any` in production code (tests may bridge mocks with it).
- Early returns over nested conditionals. Extend with new slices, not new `if` branches in existing services.
- Conventional Commits. Work-unit commits keep tests and docs with the behavior.
- Strict TDD: write the test, see it fail, then implement.

## Where to look

Each package and app has its own `CLAUDE.md` (purpose, structure, commands, conventions, testing, what not to do). Architecture overview: `docs/architecture.md`. Decisions: `docs/adr/`. Feature tracking: `odd/tasks/`.
