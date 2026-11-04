# ADR 0003: Accounts, individual and shop

Status: accepted (2026-11-04). Supersedes the "tenant = Clerk organization" model of `docs/evaluation-2026-11.md` section 5.

## Context

- In General Roca, barbers are mostly self-employed (monotributistas), rent a chair or box and move between shops often. The first clients are 4 barbers in one shop whose owner does not use the app. Each barber pays for themselves.
- In larger cities, shops employ barbers. The owner wants to add them and would be billed per active barber.
- The first design made the tenant a Clerk organization (the shop). An independent barber cannot be billed alone under it, and a barber who changes shop would lose their data and public link.

## Decision

- The tenant and billing unit is an **Account** with `kind`:
  - `individual`: one barber. Owned by a Clerk user (`owner_clerk_user_id`); at most one individual account per user (partial unique index). The shop where they work is only `location_name` / `location_address` on the account.
  - `shop`: an owner's Clerk organization (`clerk_org_id`, unique) with several barbers, billed per active barber. Phase 1 builds the data model only; onboarding, invitations, roles and billing come later.
- Everything (professionals, services, schedules, exceptions, bookings) belongs to an account through `account_id`. CHECK constraints keep the kind consistent with its Clerk identifiers.
- `Professional.slug` is globally unique: the public link is `/{slug}`, regardless of account.
- A booking stores a **snapshot** of the account's location name and address at booking time, so the client sees the right place after the barber moves.
- Tenant consistency is enforced by the database: `professional` has `unique (account_id, id)` and every barber-owned table references it with the composite FK `(account_id, professional_id)`. A row can never point at another account's barber, even if application code forgets a filter.
- A barber who moves to another account gets a new `professional` record there; history stays with the old account.
- Timezone, grid step and hold minutes live on the account; minimum notice, deposit and alias stay per barber. Services are per barber (own duration and price).

## Consequences

- Every query is scoped by `accountId`, resolved server-side from the Clerk session.
- The any-barber availability engine and the organization capabilities (`capabilities.ts`, `orgProcedure`) stay in the code but are unused until shop accounts exist.
- `booking (professional_id, service_id)` references `service (professional_id, id)`, so the database guarantees a booking's service is its own barber's. A NULL `service_id` (manual blocks) is allowed: the default MATCH SIMPLE skips the check.
- Migrations were regenerated from scratch because none had ever been applied; from the first `main` deploy they are append-only.
- Moving a barber between accounts is a data problem to solve when it happens (new record, no history transfer).

## Alternatives considered

- **Shop as tenant via Clerk organizations only** (the previous design): rejected, independent barbers cannot be billed alone and moving shops loses data.
- **Barber as the only tenant**: rejected, no room for shops that pay per barber.
- **A shared shop entity without an owner account**: rejected by the user for now; revisit if several independent barbers in one shop ask to share a catalog.
