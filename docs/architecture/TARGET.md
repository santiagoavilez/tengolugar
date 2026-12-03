# Evolve the existing vertical slices

Keep the Next.js/tRPC modular monolith and the managed providers already in place. Deliver one usable change at a time, through the database, API and UI as needed. This is a direction for future work, not a migration plan or authorization to change production. See [Current architecture](CURRENT.md) for observed behavior and the [audit backlog](../audit/BACKLOG.md) for implementation priority.

## Put rules where they can be enforced

| Boundary | Owns | Real example |
| --- | --- | --- |
| Next.js route or tRPC procedure | Transport, input validation, authenticated context, wiring concrete dependencies | [Booking router](../../packages/api/src/modules/booking/booking.router.ts) wires `createBookingService` to its repository and collaborators. |
| Feature service | Business rules, contextual authorization beyond the procedure gate, state transitions and orchestration | [Booking service](../../packages/api/src/modules/booking/booking.service.ts) with [service tests](../../packages/api/src/modules/booking/__tests__/booking.service.test.ts). |
| Repository and PostgreSQL | Tenant-scoped queries, atomic persistence, and database invariants | [Booking repository](../../packages/api/src/modules/booking/booking.repository.ts); [ADR 0004](../adr/0004-time-model-and-double-booking.md) explains why the database, not an availability read, prevents overlaps. |
| Table-bound schema | Reusable validation and inferred types used by API and UI | [DB schemas](../../packages/db/src/schemas.ts). Do not add parallel DTOs just to hide Drizzle. |

Use the [health slice](../../packages/api/src/modules/health/health.router.ts) for a minimal service with an injected clock and no repository. Use the booking slice when there is persistence. Keep feature-only tests, policy helpers and collaborators beside their slice; share only code with real consumers. An integration or another slice can satisfy a small consumer-owned contract, as the [gallery router](../../packages/api/src/modules/gallery/gallery.router.ts) does with photo signing and deletion. Do not import private implementation details across slices or demand a port for every function. Do not create new import cycles.

When an invariant spans data owned by two slices, use one explicit service operation and a shared transaction where the database must commit both writes or neither. A provider call is not part of a PostgreSQL rollback: persist only the state needed to retry or reconcile a failed external action, and do not add a queue or generic event framework without a measured need. The [availability engine](../../packages/api/src/modules/availability/README.md) remains pure and advisory. Preserve the exclusion constraint, half-open time intervals and account timezone rules when changing booking flows.

## Keep identity and capabilities distinct

Keep internal `Account.id` and `Professional.id` as ownership keys. Resolve the individual account as today from the signed-in Clerk user; never treat an account or professional ID from the client as authority. For a shop, the proposed increment resolves the active Clerk organization to its internal account, checks active membership and the capability in `capabilities.ts`, then validates any selected professional against that account. Actor identity and the target professional are separate, especially when an owner acts for staff. No cross-tenant history moves with a public slug.

Existing [account and URL decisions](decisions/README.md) stand. The [shop identity proposal](../adr/0009-shop-identity-authority.md) has open membership and revocation questions; [Multi-tenant product direction](../product/MULTI_TENANT.md) sets discovery scope. A model for locations, service-first booking, reception access, multiple memberships or subscriptions is not a prerequisite for the current audit. Do not infer that the presence of an organization role helper means shop routes enforce membership today.

## Keep provider code at the boundary

| Today | Follow-up only if it solves a concrete problem |
| --- | --- |
| Vercel route handlers and cron scheduling | Keep handlers focused on entry authorization and delegation to the feature service. Test retry and idempotency before expanding job volume. An independent worker can wait. |
| PostgreSQL on Supabase and Drizzle | Keep tenant predicates and composite foreign keys; validate critical behavior on a disposable PostgreSQL instance. Evaluate row-level security only against the actual runtime connection role and policy design. |
| Clerk identity and organization capability plumbing | Keep SDK access at context/provisioning boundaries. Do not introduce a second writer of membership or a replacement auth provider. |
| Cloudinary public photos and deposit proof code | Separate public media and private proof access. Reuse concrete wrappers such as [Cloudinary deposit proofs](../../packages/api/src/lib/cloudinary-deposit-proofs.ts). Retention, remote deletion and error recovery belong to the owning slice. |
| Google Maps, Meta WhatsApp and Web Push | Keep map and notification helpers concrete. Prefer useful degradation when a map is unavailable; prove notification authorization, idempotency, consent and spend limits before expanding automation. |
| Manual deposits; Mercado Pago is a separate future integration | Keep transfer review human-approved. If approved later, place provider verification/reconciliation behind the deposit or payment slice, not in UI redirects. Keep customer payment state separate from SaaS access. |

Keep a reproducible contributor setup and document which providers it actually needs. Improve boundaries only when they close an audit finding, make a risky rule testable or remove demonstrated duplication. Do **not** reorganize into Clean/Hexagonal layers, split this app into microservices, extract a general booking engine, add one interface per class, replace providers or make turnkey self-hosting a source-release gate. See [managed infrastructure](../adr/0008-managed-infrastructure.md) and [open-source readiness](../audit/OPEN_SOURCE_READINESS.md).

## Check each future slice

- New private access has a negative cross-account test and, for staff actions, a negative wrong-role or revoked-member test.
- Business logic is testable through existing factories with fake dependencies; PostgreSQL or provider behavior is not declared verified from mocks.
- A schema change preserves existing booking IDs, history and token links; record compatibility and rollback or forward-fix steps before rollout.
- The diff delivers the feature through the existing layers and documents any justified exception. Commands and execution status belong in [Validation](../audit/VALIDATION.md).
