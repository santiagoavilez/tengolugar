# ADR 0010: Evaluate public source for the managed SaaS

Status: proposed (2026-12-03). No license, release scope or visibility change approved.

## Context

Public source could make contribution and review easier without requiring a supported self-hosted product. The repository was built with copied and adapted code as described in [ADR 0001](0001-base-from-fulbbo-whitelist-copy.md) and [ADR 0005](0005-reuse-fulbbo-code.md). Those records explain provenance but are not a release rights review.

## Proposal

Keep the managed SaaS and evaluate publishing an approved source scope. AGPL-3.0 is the candidate, not the repository's license. Before selection, confirm rights and compatibility of code, dependencies and assets with qualified review as needed; keep brand permissions separate. Compare remaining private (lower exposure, no public contribution) with opening an approved ref (public collaboration, increased security and maintenance obligations). Do not require turnkey self-hosting; disclose which provider accounts and costs remain.

## Consequences

- Use the [open-source readiness checklist](../audit/OPEN_SOURCE_READINESS.md) for release evidence, including redacted history/asset review, privacy, safe fixtures, a private reporting path and explicit founder authorization.
- Keep future hosted pricing separate from the license and from any later self-hosting design. Do not add commercial usage restrictions to an open-source license.
- Keep technical publication and commercial announcements separate. Neither this proposal nor a date in the [launch plan](../product/LAUNCH.md) authorizes publication.
