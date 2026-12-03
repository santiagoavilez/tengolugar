# ADR 0009: Resolve shop membership before granting tenant access

Status: proposed (2026-12-03). Does not supersede [ADR 0003](0003-accounts-individual-and-shop.md) or [ADR 0007](0007-target-multi-staff-businesses.md).

## Context

`createProfessionalProcedure` and `resolveIndividual` in [trpc.ts](../../packages/api/src/trpc.ts) resolve individual accounts server-side. `orgProcedure` checks a Clerk organization role through [capabilities.ts](../../packages/api/src/auth/capabilities.ts), but this is not a shop account resolver. The [shop feature design](../../odd/tasks/shops-rbac.md) records which onboarding, invitation and authorization decisions are still open.

## Proposal

Keep Clerk as the identity provider and propose it as the authority for active shop memberships and organization roles. Keep the application authoritative for internal account/professional mapping, application capabilities, domain ownership and business state. Fail closed if the authenticated actor has no permitted membership for the selected shop or the requested resource does not belong to it. Keep `Account.id` and `Professional.id` stable; use Clerk IDs as external references. Define the membership freshness and revocation check before choosing whether a session claim alone is sufficient.

## Consequences

- Approve the role matrix, revocation timing and invitation/organization-switch behavior before implementation. Do not introduce a local membership mirror by default. If one is needed, decide who writes it and how to reconcile delayed, duplicate or out-of-order events.
- Stage a shop resolver and bounded capabilities without changing the individual path or moving historical data. Preserve existing account ownership, booking tokens and confirmed slug policy; link product decisions in [Multi-tenant](../product/MULTI_TENANT.md).
- Verify no access on wrong tenant, wrong role, inactive or removed membership, or organization switch. Test owner access for an allowed professional without granting it for another account. Review private files, jobs, exports, statistics and cache keys under the same boundary.

## Alternatives considered

- Local membership as the sole authority provides independent control but needs explicit provisioning, revocation, reconciliation and operator tooling. Revisit only if actual role or membership needs exceed the Clerk-backed model.
- A dual-write authority leaves conflicts ambiguous; do not use it.
