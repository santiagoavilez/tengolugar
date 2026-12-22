# CLAUDE.md

Guidance for AI agents and contributors working in this repository.

For audit work, start with [STATUS](docs/audit/STATUS.md) and the [canonical backlog](docs/audit/BACKLOG.md). Use the [session checklist](docs/audit/README.md#resume-and-close) to hand off and close.

## Non-negotiable rule: every feature merged via PR must be documented AND tested — enforced by the pr-guard step of the CI

If a PR changes production source (`apps/*/src/**` or `packages/*/src/**`, excluding test files) it MUST also change:

1. at least one test file (`**/*.test.ts(x)`, `**/__tests__/**`, `**/e2e/**`), and
2. at least one documentation file (`docs/**`, any `CLAUDE.md`, any `README.md`, `odd/**`).

The pr-guard step of the `quality` job in `.github/workflows/ci.yml` (part of the required `ci` check) runs `scripts/pr-guard` on every PR into `main` and fails it otherwise. CI does not run on PRs between feature branches (Actions minutes on a private repo), so before pushing any slice run locally: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build` and `pnpm test:integration` (with `pnpm db:test:up`); `pnpm --filter @acme/pr-guard check <base-branch>` checks the rule locally. Docs-only, test-only and tooling-only PRs pass. Do not weaken the rule; satisfy it. Details: `scripts/pr-guard/CLAUDE.md`.

## Vertical slices, local first

Every slice goes DB -> API -> UI and is complete when you can use it. It ships its local run instructions (README "Run locally") and is tried locally with `pnpm dev:local` before it reaches production. No horizontal layer phases (an API with no screen is not done).

## Product

Multi-trade appointment SaaS for the Argentine market. The ideal customer works strictly by advance appointment: businesses with staff (aesthetic centers, hair salons, nail studios, massage, barbershops...), where owners manage staff, services and availability and professionals manage their own agenda, and independent professionals who only work by appointment (manicurists first). Customers book slots. Walk-in trades (most independent barbers) are supported but are not the focus (`docs/adr/0007-target-multi-staff-businesses.md`). Never write docs, comments or copy as if every user were a barber: say professional / business; a barber is one example. The business case and market evaluation live in `docs/evaluation-2026-11.md`.

**Fulbbo is a separate product.** This repository began as a whitelist copy of its skeleton (see `docs/adr/0001-base-from-fulbbo-whitelist-copy.md`). Fulbbo code may be reused by copy, module by module, adapted to this repository's layers and tenant rules and arriving with its own tests here (`docs/adr/0005-reuse-fulbbo-code.md`). Never depend on `../fulbito` (no imports, links or packages), never write there, and never bring its branding, copy or data.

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

The tenant is the **Account** (`kind` = `shop` = a business's Clerk organization billed per professional, the primary customer, or `individual` = one professional who pays for themselves; see `docs/adr/0003-accounts-individual-and-shop.md`). Every table except `Account` carries `accountId` and every query is filtered by it. The account is resolved on the server from the Clerk session (`ctx.auth.userId` for individuals, `ctx.auth.orgId` for shops), never from client input. A missing filter is a data leak between businesses: treat it as a blocker in review.

## Auth and roles

Roles apply to shop accounts only (an individual professional owns their account and needs none). They come from Clerk organizations: `org:admin` = owner, `org:member` = professional. Plan and role matrix: `odd/tasks/shops-rbac.md`. Policy lives in ONE place, `packages/api/src/auth/capabilities.ts` (`hasCapability(role, capability)`), enforced by `orgProcedure(capability)`. Never check roles ad hoc in a procedure.

## Conventions

- Code, identifiers, comments, docs and CLAUDE.md files in English. User-facing UI copy and `TRPCError` messages in neutral Spanish (Argentina).
- Zod schemas for table-bound input live next to the DB schema, not inline in routers.
- No `as any` in production code (tests may bridge mocks with it).
- Early returns over nested conditionals. Extend with new slices, not new `if` branches in existing services.
- Conventional Commits. Work-unit commits keep tests and docs with the behavior.
- Strict TDD: write the test, see it fail, then implement.

## Dates in tests

A test that mixes a fixed date with the real clock is a time bomb: it passes for months and breaks on the day the fixed date becomes "today" (or the past). `day-agenda-container.test.tsx` broke CI twice that way (2026-11-08 and 2026-11-09).

- When the code under test reads "today" (the real clock), build dates relative to it: `addDays(todayIn(new Date(), tz), n)` (`apps/nextjs/src/lib/schedule-exceptions.ts`), never a literal. In e2e, `addDays(todayBA(), n)`.
- A fixed date is fine only when the test also injects `now` (services take `now: () => Date`), so the real clock never enters.
- Do not freeze the clock to a fixed day to make a test pass: that hides the bomb instead of removing it.
- `TEST_SHIFT_DAYS=N pnpm test` runs the unit tests as if today were N days ahead (`@acme/db/testing/time-travel`, a Vitest setup file in db, api and web). CI runs them one year ahead on every PR, and `time-travel.yml` runs them one and two days ahead every morning, so a bomb fails before its day. Before merging tests that touch dates, run `TZ=UTC TEST_SHIFT_DAYS=1 pnpm test` and `TZ=UTC TEST_SHIFT_DAYS=365 pnpm test` locally: CI runs in UTC, and a test can pass on an Argentina machine only because the process zone happens to match the account's.

## Code principles

Rules for every change; reviews check them. Each has the one example to copy.

- **SRP (one job per unit).** Router = transport, service = rules, repository = queries. In React, a container owns data and presentational components take props. One component or hook per file. Example: `agenda-container.tsx` calls tRPC; `onboarding-form.tsx` only renders and validates.
- **OCP (extend by adding).** A new behavior is a new module, slice, procedure or config entry, not another `if` in an existing service. Example: a new onboarding step is one entry in `onboarding-steps.ts` plus one component; the stepper does not change.
- **LSP / ISP (small ports owned by the consumer).** A service depends on the smallest interface it needs, and any implementation must be swappable. Example: the account service takes a `photos: PhotoUploadsPort` (sign, prefix check, destroy), not the Cloudinary SDK. Same for the profile resolver and org membership.
- **DIP (dependencies arrive through the factory).** Services and components never import `db`, Clerk, Cloudinary or `process.env`; `createXService({ repository, ...ports })` receives them, and wiring happens once at the top of the router. Tests pass fakes.
- **KISS.** The simplest code that works; explicit over magic. No clever generics, no hidden control flow. A longer plain function beats a short puzzle.
- **YAGNI.** Build for the current slice only: no options, flags, generic renderers or layers "for later". Park deferred ideas in the feature doc (`odd/tasks/`), not in code. Example: steps render explicit components; only navigation and validation are generic.
- **DRY (one source of truth, rule of three).** Zod schemas live in `@acme/db` and serve both API and forms; constants such as `RESERVED_SLUGS` and the default timezone are defined once. Do not merge code that only looks alike: wait for the third real repetition before extracting.
- **Readability.** Names say intent; early returns over nesting; small functions; comments only for the why. Example: `slugBlocks(fields)` reads like the rule it enforces.

## Where to look

Each package and app has its own `CLAUDE.md` (purpose, structure, commands, conventions, testing, what not to do). Architecture overview: `docs/architecture.md`. Start with the ten-minute product tour: `docs/start-here.md`. System map and feature guides: `docs/map.md`. Decisions: `docs/adr/`. Feature tracking: `odd/tasks/`.
