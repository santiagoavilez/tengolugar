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

## Modules and capability matrix

Tenant isolation is the core invariant. The tenant is resolved from `ctx.orgId` (the Clerk org id, set by `orgProcedure`) through `tenantPort.resolveTenantId(orgId)` (throws `PRECONDITION_FAILED` when the org has no tenant). It is never read from client input. Every repository method takes `tenantId` and filters by it, so an id from another tenant behaves as not found (`NOT_FOUND`). Unique violations (Postgres `23505`) are mapped to a Spanish `CONFLICT` in the service via `lib/pg-errors.ts`.

| Procedure | Capability | Who |
| --- | --- | --- |
| `tenant.current`, `professional.list`, `professional.me`, `service.list`, `service.listOfferings` | `manage_own_agenda` | owner and barber (lowest capability = any org member) |
| `tenant.create`, `tenant.update`, `professional.create/update/setActive` | `manage_staff` | owner |
| `service.create/update/setActive`, `service.setOffering/removeOffering` | `manage_services` | owner |

- `tenant`: bootstrap (1:1 with the Clerk org), settings, and `TenantPort` for the other modules.
- `professional`: barbers (soft delete via `setActive`). A `clerkUserId` is verified through `OrgMembershipPort` (`clerk-org-membership.ts`, Clerk Backend API) before it is stored.
- `service`: services and per-barber offerings (duration and price, upserted on `(professionalId, serviceId)`). Both ids must belong to the tenant; the barber side goes through `ProfessionalPort`.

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
- Repository: `createXRepository(db)`, Drizzle only. EVERY query is filtered by `tenantId` (= `ctx.auth.orgId`).
- Authorization: gate procedures with `orgProcedure("<capability>")`. Add capabilities in `auth/capabilities.ts`; never inspect roles inside a procedure.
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
- Query without a `tenantId` filter.
- Define Zod schemas inline in routers.
- Use `as any` in production code.
- Import Fulbbo code.
