# packages/api

tRPC v11 backend as a modular monolith (vertical slice + service layer). Consumed by `apps/nextjs`.

Code principles (SOLID, KISS, YAGNI, DRY): see the root `CLAUDE.md`, section "Code principles".

## Structure

```
src/
  trpc.ts                 # context (Clerk auth + db), publicProcedure, protectedProcedure, professionalProcedure, orgProcedure(capability)
  root.ts                 # appRouter: one entry per module
  index.ts                # public exports (appRouter, createCaller, types)
  auth/capabilities.ts    # pure role policy: ORG_CAPABILITIES + hasCapability(role, capability)
  modules/<domain>/
    <domain>.router.ts    # thin; wires deps at top level
    <domain>.service.ts   # factory with DI; all business logic
    <domain>.repository.ts# Drizzle queries only (optional when the module has no persistence)
    __tests__/
```

`modules/availability/` holds the pure slot engine (`domain/`, see its README); Phase 2 adds service/repository/router around it.

`modules/account/` (onboarding, `me`, profile and account settings of the signed-in individual barber), `modules/service/` (the barber's own services) and `modules/schedule/` (weekly schedule and exceptions) are the persistence examples; `modules/health/` is the minimal one with no repository.

## Commands

```bash
pnpm --filter @acme/api test
pnpm --filter @acme/api typecheck
pnpm --filter @acme/api build
```

## Conventions

- Router: validate input with a shared Zod schema, call the service, return. No logic.
- Service: `createXService({ repository, ...ports })`. Receives everything through its factory; never imports `db`. Throws `TRPCError` with Spanish, user-facing messages.
- Repository: `createXRepository(db)`, Drizzle only. EVERY query is filtered by `accountId`, resolved server-side from the Clerk session, never from input.
- Authorization: shop-account procedures are gated with `orgProcedure("<capability>")` (unused until shop accounts exist; individual barbers need no roles). Add capabilities in `auth/capabilities.ts`; never inspect roles inside a procedure.
- Cross-module calls go through ports (interfaces owned by the consumer), not imports of another module's internals.
- Clerk ids vs DB ids: `ctx.auth.userId` / `orgId` are Clerk ids. Resolve to DB ids before comparing with FK columns.
- Contexts are typed explicitly (`TRPCContext`) so declaration emit stays portable.

## How to test

- Strict TDD: write the failing test first.
- Service test: `createTestService()` builds the service with `vi.fn()` dependencies; `vi.resetAllMocks()` in `beforeEach`.
- Router test: `vi.hoisted` mock of the service, mock `@acme/db/client` and `@clerk/nextjs/server`, call through `createCallerFactory`; `vi.clearAllMocks()` in `beforeEach`.
- Capabilities: every capability x role combination is asserted in `auth/__tests__/capabilities.test.ts`; adding a capability fails that test until the expected table is updated.

## Do NOT

- Put Drizzle in services or logic in routers.
- Query without an `accountId` filter.
- Define Zod schemas inline in routers.
- Use `as any` in production code.
- Import Fulbbo code.

## Individual barber API (ADR 0003)

- `professionalProcedure` = `protectedProcedure` + a resolver that maps `ctx.auth.userId` to the individual `Account` (`ownerClerkUserId`) and its professional, adding `ctx.accountId` and `ctx.professionalId`. Not onboarded: `PRECONDITION_FAILED` ("Todavía no creaste tu cuenta"). `createProfessionalProcedure(resolve)` takes the resolver so the middleware is unit-tested without a DB.
- Tenant-scoping rule: `accountId` and `professionalId` always come from `ctx`, never from input (Zod strips unknown keys; routers pass only ctx ids). Every barber-owned repository query filters by BOTH. Another barber's row is "not found" (`NOT_FOUND`), never "forbidden".
- `account.me` / `account.onboard` use `protectedProcedure` (no account exists yet). Onboarding creates account + professional in one transaction; unique violations (`lib/pg-errors.ts`, constraint name) become `CONFLICT`.
- Onboarding input (`OnboardSchema`): name, slug, WhatsApp (required, normalized to the `wa.me` form `549` + 10 digits by `normalizeArgentineWhatsapp`), address (required), shop name and bio (optional), `photoPublicId` (required). There is no timezone: the DB default `America/Argentina/Buenos_Aires` applies. Reserved slugs (`RESERVED_SLUGS`, exported by `@acme/db`) are rejected with `BAD_REQUEST`.
- `account.checkSlug({ slug })` -> `{ available, reason?: "invalid" | "reserved" | "taken" }`; format and reserved words never hit the DB, uniqueness is global across accounts.
- Photos: `lib/photo-upload.ts` is the Cloudinary adapter behind the service's `photos` port. `account.signPhotoUpload` (mutation) returns signed params (SHA-1 over sorted params + secret, `allowed_formats` image-only, `asset_folder` = the user's prefix so dynamic-folder accounts file the asset there) for a public id `{CLOUDINARY_FOLDER}/professionals/{clerkUserId}/{random}`; `account.onboard` rejects any `photoPublicId` outside the caller's prefix. Env (`CLOUDINARY_*`) is read in `account.router.ts` and fails lazily with a clear message when missing. The 5 MB cap is client-side only.
- The slug is NOT editable after onboarding (`UpdateProfileSchema` omits it): a change would break shared `/{slug}` links. Changing shop = `account.updateSettings` with a new `locationName`/`locationAddress`.

## Integration tests

Repository tests against real Postgres live in `src/modules/<domain>/__tests__/*.integration.test.ts`, excluded from `pnpm test`. They use the harness from `@acme/db/testing` (`testDb`, `setupTestDb`, `truncateAll`, `seed*`). Run `pnpm db:test:up && pnpm test:integration && pnpm db:test:down` from the root (db suite, then api suite, sequentially: they share one database). Cast the harness db with `as unknown as Parameters<typeof createXRepository>[0]`.

Coverage: every repository (account, service, schedule) has a case per scoping condition: another account's rows, another barber's rows in the same account, and the mismatched "account A + barber B" pair. `replaceWeekly` atomicity is tested by forcing a CHECK failure mid-transaction. Add a case whenever a repository method is added, and mutation-check it (drop one `accountId`/`professionalId` condition, expect a red test).

## Schedule module

- `schedule.getWeekly` / `setWeekly({ rows })` / `listExceptions({ from, to })` / `createException` / `deleteException({ id })`, all `professionalProcedure`, own data only.
- `setWeekly` replaces the whole week in ONE transaction (delete + insert), so a failing row keeps the previous week. Rows on the same day must not overlap (`BAD_REQUEST`); touching rows (09:00-13:00 + 13:00-18:00) are adjacent and allowed. An empty `rows` clears the week.
- `listExceptions` returns exceptions overlapping the half-open range `[from, to)`. Another barber's exception id on `deleteException` is `NOT_FOUND`.
