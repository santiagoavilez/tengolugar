# ADR 0010: Evaluate public source for the managed SaaS

Status: accepted (2026-12-14) for the license: AGPL-3.0-only. Release scope and the visibility change still need explicit founder authorization (proposed 2026-12-03).

## Context

Public source could make contribution and review easier without requiring a supported self-hosted product. The repository was built with copied and adapted code as described in [ADR 0001](0001-base-from-fulbbo-whitelist-copy.md) and [ADR 0005](0005-reuse-fulbbo-code.md). Those records explain provenance but are not a release rights review.

## Proposal

Keep the managed SaaS and evaluate publishing an approved source scope. AGPL-3.0 is the candidate, not the repository's license. Before selection, confirm rights and compatibility of code, dependencies and assets with qualified review as needed; keep brand permissions separate. Compare remaining private (lower exposure, no public contribution) with opening an approved ref (public collaboration, increased security and maintenance obligations). Do not require turnkey self-hosting; disclose which provider accounts and costs remain.

## Consequences

- Use the [open-source readiness checklist](../audit/OPEN_SOURCE_READINESS.md) for release evidence, including redacted history/asset review, privacy, safe fixtures, a private reporting path and explicit founder authorization.
- Keep future hosted pricing separate from the license and from any later self-hosting design. Do not add commercial usage restrictions to an open-source license.
- Keep technical publication and commercial announcements separate. Neither this proposal nor a date in the [launch plan](../product/LAUNCH.md) authorizes publication.

## Decision (2026-12-14)

The founder chose **AGPL-3.0-only** over MIT: anyone may read, run, fork and contribute, but whoever offers a modified version as a network service must publish its source, so a closed clone of the managed service is not possible. Evidence reviewed:

- Production dependencies are permissive or weak-copyleft (MIT, Apache-2.0, ISC, BSD, BlueOak, MPL-2.0, LGPL for the `sharp` binary, FSL for `sentry`); none is vendored, so none blocks the license (`pnpm licenses list --prod`).
- The create-t3-turbo skeleton (MIT, © 2023 Julius Marminge) and the vendored Plus Jakarta Sans files (OFL-1.1) keep their notices in `NOTICE` and `apps/nextjs/assets/fonts/OFL.txt`.
- Fulbbo provenance is not a blocker: the founder is its sole owner (owner statement, 2026-12-06).
- The "Tengo Lugar" name and logo stay outside the license.

Files: `LICENSE` (official FSF text), `NOTICE`, `"license": "AGPL-3.0-only"` in every `package.json`, README "License" section. No qualified legal review was obtained; the founder accepted that.
