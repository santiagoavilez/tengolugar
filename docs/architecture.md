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

A tenant is a Clerk organization. `tenantId` = `ctx.auth.orgId`. Every table has a `tenantId` column and every repository query filters by it. Customer-facing public routes (future) resolve the tenant from the URL, never from a client-supplied id they could tamper with.

## Auth and capabilities

Clerk provides identity and organizations. Roles: `org:admin` (owner) and `org:member` (barber). The role policy is a pure map in `packages/api/src/auth/capabilities.ts`; `orgProcedure(capability)` enforces it. Current capabilities: `view_all_agendas`, `manage_staff`, `manage_services` (owner); `manage_own_agenda`, `approve_own_deposits` (owner + barber).

## Middleware

`apps/nextjs/src/middleware.ts` is private by default. Public routes are an explicit allow-list (home, sign-in, offline, PWA assets, tRPC which authorizes per procedure).

## PWA

`manifest.json` (start URL `/agenda`) and a minimal service worker that only serves `/offline` when navigation fails. No push, no data caching yet.

## Quality gate

CI jobs: `quality` (format, lint, lint:ws, typecheck), `build`, `test`, `pr-guard` (PRs only). Rule and rationale: root `CLAUDE.md`.

## Phase 0 scope

This is the skeleton only. Domain tables, the availability engine and the first features arrive in Phase 1+ (see `odd/tasks/`).
