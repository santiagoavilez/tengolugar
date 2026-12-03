# Architecture decisions

[docs/adr](../../adr/) is the canonical record. The audit handoff's 0001–0004 labels describe topics, not repository numbers; those numbers are already in use. This crosswalk links the original decisions and continues the existing sequence without copying or renumbering them.

| Handoff topic | Canonical record | Status |
| --- | --- | --- |
| 0001 · Managed infrastructure | [ADR 0008](../../adr/0008-managed-infrastructure.md) | Accepted as a constraint on this work; no provider change authorized. |
| 0002 · Tenant identity | [ADR 0003](../../adr/0003-accounts-individual-and-shop.md) and [ADR 0007](../../adr/0007-target-multi-staff-businesses.md); [ADR 0009](../../adr/0009-shop-identity-authority.md) covers the unresolved authority boundary. | Existing account/URL decisions accepted; new shop authorization design proposed. |
| 0003 · Open-source model | [ADR 0010](../../adr/0010-managed-saas-open-source-model.md) | Proposed; no license or publication approved. |
| 0004 · Vertical Slice + Service Layer | [ADR 0011](../../adr/0011-preserve-vertical-slice-service-layer.md), grounded in [ADR 0001](../../adr/0001-base-from-fulbbo-whitelist-copy.md), [ADR 0002](../../adr/0002-no-generic-booking-core-yet.md) and [ADR 0005](../../adr/0005-reuse-fulbbo-code.md). | Existing convention retained as an explicit constraint. |

[ADR 0004](../../adr/0004-time-model-and-double-booking.md) still owns the time model and booking invariant. Use [Target architecture](../TARGET.md) for examples and [the backlog](../../audit/BACKLOG.md) for task status.
