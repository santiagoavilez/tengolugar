# Public booking module

Public, unauthenticated barber discovery and appointment management. The slug selects a barber; a private bearer token selects one appointment. This module orchestrates booking, availability, verification and notices. It does not implement payment collection or an any-barber booking endpoint.

Read [API conventions](../../../CLAUDE.md) and [the feature guide](../../../../../docs/features/public-booking.md) before changing behavior. [Manage-link guide](../../../../../docs/features/manage-booking.md) covers client lifecycle changes.

## Component wiring

The service coordinates the booking experience. A port is a small contract it needs; the router supplies a concrete implementation. Dashed edges show internal repository reuse or pure calculations, not network services. Optional hooks have no-op defaults, but the real router wires providers.

```mermaid
flowchart LR
  Router["Public booking router: composition root"] --> S["Public booking service"]
  S --> RPort["PublicBookingRepository"]
  RPort --> Repo["Public booking repository"]
  Repo -.-> BRepo["Booking repository: locks and insertion"]
  Repo -.-> GRepo["Gallery repository: photos"]
  Repo --> DB["Postgres"]
  BRepo --> DB
  GRepo --> DB
  S --> VPort["PhoneVerificationPort"]
  VPort --> V["Phone verification service and account-owned repository"]
  V --> DB
  V --> Meta["WhatsApp code sender"]
  S --> NPort["BarberNotifier"]
  NPort --> Push["Push service: notifyBarber"]
  S --> HPort["NoticeRecorder"]
  HPort --> History["Notification service: recordNotice"]
  S --> WPort["WaitlistHooks"]
  WPort --> Wait["Waitlist router adapters and service"]
  S -.-> Engine["Pure availability functions"]
  Config["Injected clock, token generator, demo policy and verification flag"] --> S
```

Evidence: `packages/api/src/modules/public-booking/public-booking.router.ts`, `packages/api/src/modules/public-booking/public-booking.service.ts`, `packages/api/src/modules/public-booking/public-booking.repository.ts`. The push, notification and waitlist providers own their own persistence and external delivery; the public service does not query their tables directly.

## Service public API

Factory: `createPublicBookingService` in `packages/api/src/modules/public-booking/public-booking.service.ts`. Router validates inputs with shared DB schemas; service methods expect those parsed inputs.

| Function                                | Guarantee                                                                                                                                                                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| activeSlugs()                           | Sorted active professional slugs for the sitemap, excluding resolved demo identity. Not filtered by paid access.                                                                                                                      |
| profile(slug)                           | Explicit public profile, active services, work photos, hours, availability/access flag and computed working status. Missing/inactive slug is NOT_FOUND. Service ids are public; account/professional ids are not returned.            |
| slots(slug, serviceId, date)            | Own active service; local date today through 60 days ahead. Returns engine-generated starts or an empty list for expired account access.                                                                                              |
| requestCode({ slug, clientPhone })      | Resolves an open account, delegates verification reservation/send. Demo returns without paid send. Non-demo explicit calls delegate even if the UI flag does not require a code.                                                      |
| verifyCode({ slug, clientPhone, code }) | Resolves account then delegates code verification; remains available after paid access expiry.                                                                                                                                        |
| create(input)                           | Checks open access, required account/phone proof, active owned service, date and current engine start. Inserts confirmed appointment with price/location snapshots and random token. Enforces two-upcoming phone cap transactionally. |
| get(token)                              | One explicit token-owned appointment view with isUpcoming/canCancel/canReschedule/cutoff. Omits phone, ids, token and deposit fields. Service display price is the current joined catalog price.                                      |
| cancel(token)                           | Idempotent for already cancelled; otherwise requires upcoming/live status and cutoff. Guarded update handles races. Existing bookings can cancel after access expiry.                                                                 |
| rescheduleSlots(token, date)            | Requires changeable booking and active service; excludes own booking from blockers. Returns no slots for expired account.                                                                                                             |
| reschedule({ token, startsAt })         | Rechecks access/cutoff/current engine slot; atomically replaces row, keeps token and booked price, moves reminder device/claim context. Same-start is a no-op after preliminary checks.                                               |

Public router names match these functions under `publicBooking` in `packages/api/src/root.ts`.

## Ports and composition

| Dependency                            | Used for                                                                                                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PublicBookingRepository               | Active slug/profile/service lookup; schedule/bookings; locked insertion; token lifecycle. Composes booking and gallery repositories rather than copying their persistence. |
| PhoneVerificationPort                 | requestCode, verifyCode, isVerified; implemented by the phone-verification module.                                                                                         |
| BarberNotifier                        | Push after committed client actions; push module adapter.                                                                                                                  |
| NoticeRecorder                        | Store the same event in notification history before push.                                                                                                                  |
| WaitlistHooks                         | Close entries on booking; offer freed start on cancellation or fully non-overlapping move.                                                                                 |
| computeProfessionalSlots / openStatus | Pure availability domain functions, not another DB/service dependency.                                                                                                     |
| now, generateToken, isDemoUser        | Injectable time/token/identity policy. Router explicitly wires the feature flag and real adapters.                                                                         |

## Invariants and failure semantics

- Slug/token resolve ownership server-side. Browser never supplies accountId/professionalId. Services are looked up under both resolved ids.
- Router mutations use fixed-hour IP buckets: create 5, code request 10, code verify 30, cancel/reschedule shared 20. Counter failure fails closed.
- Public create currently starts confirmed with holdExpiresAt null. Deposit state exists in persistence but is not activated by initialState.
- Phone cap counts future confirmed/live holds and is serialized per professional/phone. create/replace reuse booking's schedule lock, expired-hold cleanup and database exclusion guard.
- 23P01 and ScheduleConflictError become CONFLICT. On slot conflict, exact active booking token recovery requires actual successful phone proof; bypassed verification cannot recover a token. Recovery does not duplicate notices/hooks.
- Reschedule cancels old row and clears its token only inside the insert transaction. A failure restores the original. Replacement retains token and price, uses current location/current service duration and moves booking_reminder.
- **Reschedule reminder detail:** replaceBooking moves booking_reminder to the new row. It does not copy the old booking.reminderSentAt/reminderChannel into the new row's insert data. The client device follows, but the new booking can be eligible for a later reminder. Legacy booking_reminder.sentAt is not the delivery authority.
- Cancellation cutoff is account.cancellationWindowHours; 0 allows until start. Already-cancelled is safe to retry. Completion, no-show, started or expired hold is not changeable.
- tellBarber writes history first, catching failure, then bounds push wait at 3500 ms. That budget does not bound history storage. Notice failure cannot undo the booking. Waitlist router bounds its own hooks at 3500 ms and swallows errors.

## Evidence

- `packages/api/src/modules/public-booking/__tests__/public-booking.service.test.ts`
- `packages/api/src/modules/public-booking/__tests__/reschedule.service.test.ts`
- `packages/api/src/modules/public-booking/__tests__/public-booking.repository.integration.test.ts`
- `packages/api/src/modules/public-booking/__tests__/public-booking.router.test.ts`
