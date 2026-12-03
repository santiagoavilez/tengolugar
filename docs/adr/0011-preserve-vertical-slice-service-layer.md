# ADR 0011: Preserve Vertical Slice Architecture and the Service Layer

Status: accepted (2026-12-03), reaffirming the repository convention.

## Context

The original skeleton used vertical slices ([ADR 0001](0001-base-from-fulbbo-whitelist-copy.md)); [ADR 0002](0002-no-generic-booking-core-yet.md) rejected a speculative booking engine, and [ADR 0005](0005-reuse-fulbbo-code.md) already requires copied code to fit the router/service/repository pattern. This ADR records the constraint on future changes, not a redesign.

## Decision

Keep feature modules and the service layer. Put transport and wiring in routers, rules and orchestration in service factories, and Drizzle queries in repositories. Add no repository when there is no persistence. Keep contracts small and owned by real consumers. Cross-slice invariants may need an explicit shared transaction, not duplication of policy. Follow the real examples in [Target architecture](../architecture/TARGET.md).

## Consequences

- Keep behavior changes local to the feature and delivered across the necessary layers. Prefer deterministic service tests and real PostgreSQL integration tests for invariants.
- Add no new dependency cycle, generic use-case package, redundant DTO/entity layer, DI container or horizontal reorganization. Do not migrate to Clean or Hexagonal Architecture.
- Record an exception only when a concrete security, correctness or maintenance need justifies the cost. Portability alone is not a reason to reorganize this codebase.
