# ADR 0005: Reuse Fulbbo code by copy, adapted and tested here

Status: accepted (2026-11-06). Supersedes [ADR 0001](0001-base-from-fulbbo-whitelist-copy.md) on the point "no Fulbbo code may be imported later".

## Context

- ADR 0001 required the product to live "fully separated from Fulbbo, legally and in code". It was written while a partner was expected to lead this project, so the separation protected that partnership.
- The negotiation fell through. The same person owns both codebases, and nothing was signed that restricts moving code between them.
- Fulbbo already has proven pieces this product needs next, starting with web push for barbers. Rewriting them from scratch costs days and repeats bugs Fulbbo already fixed.

## Decision

- Fulbbo code **may be reused by copy**, module by module, when this product needs that behavior.
- Copy, never depend: no workspace link, package or import path pointing at `../fulbito`. Each repository builds, tests and deploys on its own.
- Copied code is **adapted on the way in**, not pasted:
  - to this repository's layers (router → service → repository, DI) and its tenant rules (`accountId` on every table and query, barber-owned rows scoped by `professionalId`);
  - English code and docs, Spanish user-facing copy;
  - known defects and leftovers (debug logs, dead branches, hardcoded fallbacks) fixed or dropped, not carried over.
- Copied code arrives **with tests in this repository**, under the same test-first rule as new code. Fulbbo's tests are a reference, not proof.
- **Branding and copy stay separate**: no Fulbbo name, logo, colors or product text in this product.
- Fulbbo stays **read-only** from this repository's work: nothing is written there as part of a change here.
- The parts of ADR 0001 about the initial skeleton (what was copied, pinned tool versions, the `@acme/*` scope) still describe how the base was built.

## Consequences

- Reusing a Fulbbo module is a normal implementation choice, recorded in the feature's task document (which module, what was changed).
- The two copies drift independently: a fix in one does not reach the other unless someone copies it on purpose.
- The PR checklist and the package `CLAUDE.md` files forbid Fulbbo **branding**, not Fulbbo code.
