# packages/api

tRPC v11 backend as a modular monolith (vertical slice + service layer). Consumed by `apps/nextjs`.

## Structure

```
src/
  trpc.ts                 # context (Clerk auth + db), publicProcedure, protectedProcedure, orgProcedure(capability)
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

`modules/health/` is the living example. It has no repository because it has no persistence: add one the moment a module touches the database.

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
