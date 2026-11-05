# ADR 0002: No generic booking core yet

Status: accepted (2026-11-03)

## Context

Appointment scheduling looks reusable across verticals (barbershops, clinics, courts). It is tempting to start with a generic "resource + slot + booking" engine configurable for any business.

## Decision

Build the first vertical (barbershops) concretely: staff, services, agendas, deposits, with its own vocabulary and rules. Do not extract a generic booking core until a second vertical actually needs it.

## Why

- Abstractions designed before the second use case guess wrong; the cost of un-guessing is higher than the cost of copying once.
- The differentiators (deposit approval by the barber, WhatsApp-first flows, local market habits) are vertical-specific.
- Vertical slices already isolate modules; a later extraction can move a stable module behind a port without a rewrite.

## Consequences

- Phase 1 models barbershop concepts directly (`accountId` on every table, exclusion constraint against double-booking in raw SQL).
- Revisit this ADR when a second vertical is on the roadmap with a real customer, not before.
