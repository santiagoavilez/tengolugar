# Documentation index

**Phase 0 audit:** Start with [audit status](audit/STATUS.md) and the [canonical audit backlog](audit/BACKLOG.md). The [audit index](audit/README.md) links evidence, the session checklist, [current](architecture/CURRENT.md) and [target architecture](architecture/TARGET.md), [decisions](architecture/decisions/README.md) and [product direction](product/VISION.md). Existing guides and production records remain reference material.

| Document                                                                                   | What it covers                                                                                                                       |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| [start-here.md](start-here.md)                                                             | Ten-minute plain-language product tour, roles, journeys and glossary                                                                 |
| [map.md](map.md)                                                                           | Current screen, API module, database and background-service map                                                                      |
| [features/](features/)                                                                     | Code-grounded user flows, rules, failure handling, security and test references; start with [the guide index](map.md#feature-guides) |
| [google-maps-setup.md](google-maps-setup.md)                                               | Interactive public map: JavaScript + Geocoding APIs, cloud style/map ID, keys, quotas and budget alerts                              |
| [architecture.md](architecture.md)                                                         | Monorepo layout, request flow, data model, time model, double-booking guarantee, tenant isolation, testing layers, auth              |
| [evaluation-2026-11.md](evaluation-2026-11.md)                                             | Market and product evaluation that motivated this project                                                                            |
| [adr/0001-base-from-fulbbo-whitelist-copy.md](adr/0001-base-from-fulbbo-whitelist-copy.md) | Why and how the skeleton was copied from Fulbbo                                                                                      |
| [adr/0002-no-generic-booking-core-yet.md](adr/0002-no-generic-booking-core-yet.md)         | Why there is no generic "booking engine" abstraction yet                                                                             |
| [adr/0003-accounts-individual-and-shop.md](adr/0003-accounts-individual-and-shop.md)       | Why the tenant is an Account (individual barber or shop) instead of a Clerk organization                                             |
| [adr/0004-time-model-and-double-booking.md](adr/0004-time-model-and-double-booking.md)     | Wall-clock rules vs instants, and why Postgres (not the app) prevents double booking                                                 |
| [adr/0005-reuse-fulbbo-code.md](adr/0005-reuse-fulbbo-code.md)                             | Why Fulbbo code may now be reused by copy, and how (adapted, tested, no branding)                                                    |
| [adr/0006-mvp-for-independent-barbers.md](adr/0006-mvp-for-independent-barbers.md)         | Why the MVP is for independent barbers who rent a chair, and the launch order (deposits last). Superseded as focus by 0007           |
| [adr/0007-target-multi-staff-businesses.md](adr/0007-target-multi-staff-businesses.md)     | Why the target is multi-staff businesses of any trade, shops own links and clients, `/{shopSlug}/{professionalSlug}`                 |
| [../CONTRIBUTING.md](../CONTRIBUTING.md)                                                   | PR workflow and the documented + tested rule                                                                                         |
| [../odd/tasks/](../odd/tasks/)                                                             | Per-feature task documents (progress and evidence)                                                                                   |

Every package and app also has its own `CLAUDE.md`. Add a new ADR in `adr/` for any decision that is expensive to reverse.
