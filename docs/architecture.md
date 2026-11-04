# Architecture

## Layout

```
apps/nextjs        Web app + PWA (Next.js 15 App Router)
packages/api       tRPC backend, modular monolith (modules/<domain>)
packages/db        Drizzle client + schema + raw SQL migrations
packages/ui        shadcn/ui primitives
tooling/*          eslint, prettier, tailwind, typescript configs, CI setup action
scripts/pr-guard   CI check: source changes need tests AND docs
```

## Request flow

```
Browser -> Next.js (Clerk middleware) -> /api/trpc -> appRouter
        -> module router (thin) -> service (business logic, DI) -> repository (Drizzle) -> Postgres
```

Server Components call the same router in-process through `~/trpc/server`; Client Components use the HTTP link through `~/trpc/react`.

## Layers inside a module

| Layer | Responsibility | May import |
| --- | --- | --- |
| Router | Input validation (Zod), calls the service | service, `trpc.ts` |
| Service | Business rules; throws `TRPCError` (Spanish messages) | repository type, ports |
| Repository | Drizzle queries only | `@acme/db` |

Dependencies are injected through factory functions (`createXService({ repository, ... })`), wired once at the top of the router file. Modules collaborate through ports: the consumer defines the interface, the provider implements an adapter.

## Multitenancy

The tenant and billing unit is the **Account** (ADR 0003): `individual` (one self-employed barber; their shop is only location text) or `shop` (an owner's Clerk organization with barbers, billed per active barber; data model only in Phase 1). Every table except `Account` has an `accountId` column and every repository query filters by it. The server resolves the account from the Clerk session, never from client input. Barber-owned rows (`service`, `weekly_schedule`, `schedule_exception`, `booking`) also carry the composite FK `(account_id, professional_id) -> professional(account_id, id)`, so the database itself rejects a row pointing at another account's barber. Each barber has a globally unique `slug` for the public link `/{slug}`; customer-facing routes resolve the barber from it, never from a client-supplied account id. A booking stores a snapshot of the location at booking time.

## Auth and capabilities

Clerk provides identity and organizations. Roles apply to shop accounts only (individual barbers own their account and have no roles; nothing calls the role code yet). Roles: `org:admin` (owner) and `org:member` (barber). The role policy is a pure map in `packages/api/src/auth/capabilities.ts`; `orgProcedure(capability)` enforces it. Current capabilities: `view_all_agendas`, `manage_staff`, `manage_services` (owner); `manage_own_agenda`, `approve_own_deposits` (owner + barber).

## Middleware

`apps/nextjs/src/middleware.ts` is private by default. Public routes are an explicit allow-list (home, sign-in, offline, PWA assets, tRPC which authorizes per procedure).

## PWA

`manifest.json` (start URL `/agenda`) and a minimal service worker that only serves `/offline` when navigation fails. No push, no data caching yet.

## Quality gate

CI jobs: `quality` (format, lint, lint:ws, typecheck), `build`, `test`, `pr-guard` (PRs only). Rule and rationale: root `CLAUDE.md`.

## Phase 0 scope

This is the skeleton only. Domain tables, the availability engine and the first features arrive in Phase 1+ (see `odd/tasks/`).
