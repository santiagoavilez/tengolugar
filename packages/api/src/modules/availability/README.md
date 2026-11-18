# availability

Pure slot engine in `domain/`. No database, no `Date.now()`, no tRPC: the caller
(`public-booking.service.ts`) maps DB rows into plain inputs and injects `now`.

```ts
computeProfessionalSlots(input): { startsAt: Date; endsAt: Date }[]
computeAnyProfessionalSlots(inputs): { startsAt: Date; candidates: { professionalId; endsAt; price }[] }[]
openStatus(input): { open: true; closesAt: Date } | { open: false; opensAt: Date | null }
```

## Component wiring

This module is the deliberate exception to the service/port/repository shape: it is a pure calculation with **no service factory, ports, repository or external provider**. Its caller supplies ordinary data and the current time. Persistence belongs to the public booking module outside this boundary.

```mermaid
flowchart LR
  UI["Client slot request"] --> Router["Public booking router"]
  Router --> S["Public booking service: caller"]
  S --> Repo["Public booking repository"]
  Repo --> DB["Postgres: hours, exceptions, bookings and service"]
  DB -->|Rows through repository| S
  S -->|Plain inputs and now| Engine["Availability domain: slot and open-status functions"]
  Engine -->|Computed times or validation error| S
  Time["Injected caller clock"] --> S
  Engine -.-> TZ["Installed timezone library and standard date functions"]
```

The time library implements wall-clock conversion, not a provider port. The calculation does not reserve anything; the booking repository and database constrain the later write. Evidence: `packages/api/src/modules/availability/domain/professional-slots.ts`, `packages/api/src/modules/availability/domain/open-status.ts`, `packages/api/src/modules/public-booking/public-booking.service.ts`.

## Rules (each has a test)

1. Candidate starts sit on a grid aligned to **local midnight** every `slotStepMin`
   (a 09:15 shift with a 30 min step first offers 09:30).
2. A slot `[start, start + duration)` must fit inside ONE shift of that weekday.
   Split shifts never merge; ending exactly at the shift end is allowed.
3. Durations longer than the step are fine; they only need to fit.
4. Exceptions block any overlapping slot. Intervals are half-open: touching edges do not overlap.
5. Bookings block when `confirmed`, or `pending_deposit` with `holdExpiresAt` null or `> now`.
   Expired holds, `cancelled`, `completed` and `no_show` do not block.
6. A slot is dropped if `start < now + minLeadMinutes`.
7. No schedule row for the weekday gives an empty result.
8. Invalid input (bad or impossible date, step/duration <= 0, negative lead, unknown
   timezone) throws `AvailabilityInputError`.

## Time model

Wall-clock rules (shifts, grid) are evaluated in the account IANA timezone with
`@date-fns/tz` (`TZDate`); outputs are absolute instants. The weekday comes from the
calendar date itself, not from an instant. Shift end uses real elapsed time, so
slot fit is checked in instants.

DST decisions:

- **Spring forward**: a candidate whose wall-clock time does not exist is skipped
  (Santiago 2026-09-06 has no 00:00-00:59, so a 00:00-03:00 shift starts at 01:00).
- **Fall back**: a repeated wall-clock hour is offered once, at its first
  occurrence. Never duplicated, never throws. The last elapsed hour of the repeat
  is not offered; accepted limitation for a rare edge.

## "Any barber"

Slots from all barbers are merged by start. `candidates` are ordered by
`professionalId` (string comparison), independent of input order. Each candidate
keeps its own `endsAt` and `price`.

## Relationship with the database

The engine is advisory: it is computed from a snapshot and can be stale by the
time the customer confirms. The real guarantee against double booking is the
`booking_no_overlap` EXCLUDE constraint in Postgres. The current public flow books one selected barber and maps `23P01` (exclusion
violation) to a slot conflict. The any-barber union helper exists, but the
public-booking service does not call it or implement candidate fallback.

## Working status is not slot availability

`openStatus` subtracts exceptions from weekly shifts, merges touching open
ranges, and returns the current closing time or the next opening within 7 days.
It does not inspect bookings. A barber can be open with no free appointments.
The public profile reads exceptions through the next 8 days for this calculation.

## Where it connects

- `packages/api/src/modules/public-booking/public-booking.service.ts` maps
  persisted data into computeProfessionalSlots and revalidates selected starts.
- `packages/api/src/modules/booking/booking.service.ts` uses subtractRanges
  for the barber agenda's working ranges.
- [Schedule and availability guide](../../../../../docs/features/schedule-availability.md)
  explains the editor, exception locks, time-zone defaults and input caps.
- [API conventions](../../../CLAUDE.md) describe repository/service boundaries.
