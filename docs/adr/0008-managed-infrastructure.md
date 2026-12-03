# ADR 0008: Keep the managed infrastructure

Status: accepted (2026-12-03), as a constraint on Phase 0 and its recommendations.

## Context

The code uses a Next.js application on Vercel with scheduled routes, PostgreSQL via Drizzle, Clerk identity, Cloudinary storage, Google Maps and Meta WhatsApp integration. See the [inventory](../audit/INVENTORY.md) for evidence and the [runbook](../production/OPERATIONS_RUNBOOK.md) for documented deployment and database operations. Repository configuration is not proof of current account settings, live availability, pricing or backup coverage.

## Decision

Keep the current stack and providers, including PostgreSQL hosted on Supabase. Add concrete wrappers or injected dependencies only where an existing slice needs to test behavior, enforce a security boundary, or remove actual duplication. Local/test PostgreSQL and reproducible contributor setup are useful now; turnkey self-hosting is not needed for a source release. This decision does not approve adding Mercado Pago, a worker or any new provider.

## Consequences

- Keep required accounts, safe environment-variable names, optional integrations and local limitations visible in contributor documentation.
- Test provider-backed flows separately from unit tests and document safe recovery. In particular, code paths do not substitute for restore and alert verification.
- Revisit portability only with evidence of operational pain, cost or contributor demand. Moving auth or storage trades managed operational simplicity for control and introduces migration, compatibility and rollback work; do not incur it preemptively.
