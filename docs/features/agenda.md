# Barber agenda and attendance

## In plain words

The barber opens a day or week to see appointments, blocked time and time away. They can add a visit received outside the public link or block time for personal work. Once a visit starts, they can mark it attended or no-show and correct that decision later. Income summaries use recorded attendance and booked prices; they do not collect or verify payments.

## What it does

The barber sees appointments, blocks and exceptions by day or week. They can add a client manually, block time, cancel a booking and record attendance. Day, month and client summaries show expected income, collected income and no-shows.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open day or week"] --> B{"Account set up?"}
B -->|No| C["Complete onboarding"]
B -->|Yes| D["Inspect visits and working ranges"]
D --> E{"Add time or open a visit?"}
E -->|Add| F["Enter appointment or block"]
F --> G{"Valid and no blocking overlap?"}
G -->|No| F
G -->|Yes| D
E -->|Open visit| H{"Visit already started?"}
H -->|Yes| I["Mark or correct attendance"]
H -->|No| J["Read details or cancel eligible visit"]
I --> D
J --> D
```

### Implementation trace

1. The agenda entry loads the signed-in business through the account query, `account.me`, and shows first-time setup or the day/week views. Date and view selection stay in the page query string.

2. Both views use the day query, `booking.day`; there is no separate week service. The server builds local midnight boundaries, reads the business schedule and visits, subtracts time-away intervals and returns a safe view without client reservation secrets.

3. The manual visit and block actions, `booking.createAppointment` and `booking.createBlock`, validate input and use the shared booking transaction. Appointments copy the service price and business location at creation.

4. The visit sheet calls cancellation or attendance actions, `booking.cancel` and `booking.markAttendance`, and refreshes agenda and summary queries after success. Month and attendance summaries are calculations over recorded visits, not payment integration.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Day or week agenda
  participant Router as Booking router
  participant Service as Booking service
  participant Repository as Booking repository
  participant DB as Postgres
  participant Wait as Waitlist hooks

UI->>Router: Read local day
Router->>Service: Resolved account and barber
Service->>Repository: Read schedule, exceptions and bookings
Repository->>DB: Scoped day queries
DB-->>UI: Ranges and safe bookings through layers
UI->>Router: Create appointment or block
Router->>Service: Validated input
Service->>Repository: Read service and settings
alt Invalid service or duration
  Service-->>UI: Refuse creation
else Valid
  Service->>Repository: Insert confirmed visit or completed history
  Repository->>DB: Schedule lock and guarded insertion
  alt Nonhistorical active overlap
    DB-->>UI: Conflict through layers
  else Saved
    Note over Service,DB: Historical overlaps return a warning, not a blocking conflict
    Service->>Wait: Close entry for nonhistorical appointment
    Service-->>UI: Refresh agenda and summaries
  end
end
UI->>Router: Cancel or mark attendance
Router->>Service: Resolve booking and validate lifecycle
alt Started appointment for attendance or cancellable booking
  Service->>Repository: Guarded update
  Repository->>DB: Preserve concurrent state conditions
  opt Successful appointment cancellation
    Service->>Wait: Offer freed slot
  end
  Service-->>UI: Refreshed status
else Finished cancellation or premature attendance
  Service-->>UI: Explain refusal
end
```

Source trace: `packages/api/src/modules/booking/booking.router.ts`, `packages/api/src/modules/booking/booking.service.ts`, `packages/api/src/modules/booking/booking.repository.ts`.

## Booking lifecycle

These are stored booking statuses, not inferred from the clock. Pending-deposit rows are supported blockers, but no current public creation or deposit-approval path creates or confirms a hold. Expiry only stops a hold blocking availability; an overlapping normal insertion can later mark it cancelled. Completed and no-show apply to appointments, not blocks. Rescheduling is a replacement, not another status; see the private-link guide.

```mermaid
stateDiagram-v2
state "Confirmed" as Confirmed
state "Pending deposit hold" as Hold
state "Cancelled" as Cancelled
state "Attended: completed" as Completed
state "No-show" as NoShow
[*] --> Confirmed: Public booking or current manual entry
[*] --> Completed: Manual visit already ended
Confirmed --> Cancelled: Barber cancels or eligible client cancels
Hold --> Cancelled: Cancel or overlapping insertion cleans expired hold
Confirmed --> Completed: Barber marks started appointment attended
Confirmed --> NoShow: Barber marks started appointment absent
Completed --> NoShow: Correct attendance
NoShow --> Completed: Correct attendance
Cancelled --> Cancelled: Repeat cancellation is a no-op
```

| Transition                                                   | Source evidence                                                                                                                          |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Creation to confirmed                                        | `packages/api/src/modules/public-booking/public-booking.service.ts:93`; `packages/api/src/modules/booking/booking.service.ts:276`        |
| Historical creation to completed                             | `packages/api/src/modules/booking/booking.service.ts:273`                                                                                |
| Confirmed or hold to cancelled                               | `packages/api/src/modules/booking/booking.repository.ts:267`; `packages/api/src/modules/public-booking/public-booking.repository.ts:298` |
| Expired hold to cancelled during overlapping insertion       | `packages/api/src/modules/booking/booking.repository.ts:233`                                                                             |
| Confirmed to completed or no-show, and corrections both ways | `packages/api/src/modules/booking/booking.service.ts:353`; `packages/api/src/modules/booking/booking.repository.ts:295`                  |
| Cancelled to cancelled                                       | `packages/api/src/modules/booking/booking.service.ts:319`                                                                                |

## Key files

| File                                                                    | Role                                                                  |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/nextjs/src/app/agenda/_components/agenda-views.tsx`               | Day/week switch and month summary.                                    |
| `apps/nextjs/src/app/agenda/_components/day/day-agenda-container.tsx`   | Date, queries, CreateDialog, BookingSheet and refresh.                |
| `apps/nextjs/src/app/agenda/_components/day/day-timeline.tsx`           | Displays working ranges, bookings, reminders and exceptions.          |
| `apps/nextjs/src/app/agenda/_components/week/week-agenda-container.tsx` | Week query composition and creation.                                  |
| `apps/nextjs/src/app/agenda/_components/day/booking-sheet.tsx`          | Booking detail, cancellation, attendance and contact actions.         |
| `packages/api/src/modules/booking/booking.service.ts`                   | Local-day projection, summaries, manual creation and lifecycle rules. |
| `packages/api/src/modules/booking/booking.repository.ts`                | Scoped persistence, schedule lock and shared transaction.             |
| `packages/db/src/schemas.ts`                                            | BookingDurationSchema, AttendanceStatsSchema and input validation.    |

## Business rules and limits

Rule anchors: `packages/api/src/modules/booking/booking.service.ts:241`, `packages/api/src/modules/booking/booking.repository.ts:150`.

- Local day is `[midnight, next midnight)`, not a fixed 24 hours. Default zone is `America/Argentina/Buenos_Aires`. UI clock ticks every 60000 ms.
- Manual appointments may be outside working hours or inside the barber's own exception. Active overlapping bookings still conflict. Blocks require end after start and have no 720-minute appointment cap.
- Manual service duration must be 5-720 minutes, even for an older persisted service. The current service editor permits 1-480; a service below 5 can therefore be public-bookable but refused by manual appointment creation.
- An appointment whose end is <= now is inserted as attended (`completed`) with attendance decision time (`attendanceMarkedAt`); one still in progress remains confirmed. No maximum historical age. Historical entries get no public token or automatic confirmation/reminder creation and skip the successful-booking hook (`onBooked`).
- A matching historical retry returns an existing confirmed/completed row, rather than duplicating history. A different overlap produces `overlapWarning: true` and a non-blocking toast.
- Day bookings omit cancelled and expired pending holds. Completed/no-show rows remain visible. Open ranges describe schedule minus exceptions, not schedule minus bookings.
- Attendance can be marked once an appointment starts, and corrected later between completed/no_show. Blocks, cancelled appointments and pending deposits are refused.
- Income counts appointments starting in the range; no-shows are excluded from expected clients/income. Collected means marked attended (`completed`), not payment processing. Booked price falls back to the current service price only for legacy null snapshots.
- Attendance groups use a 48-hour booking lead threshold. No-show rates count marked appointments only; started confirmed visits are reported as unmarked. Range endpoints are local days with exclusive `to`; input caps the range at 366 days (maximum summary day range (`MAX_STATS_DAYS`) in the shared schema).

## Edge cases and failure handling

Postgres SQLSTATE 23P01 becomes conflict error (`CONFLICT`). Normal inserts cancel only overlapping expired holds inside the same transaction; failure rolls cleanup back. Historical entries do not clean holds. Cancellation is idempotent, but completed/no_show cannot be cancelled. Concurrent cancellation/attendance uses guarded updates and re-read/refusal, not blind overwrite. Cancelling an appointment invokes waitlist.onSlotFreed; cancelling a block does not. onSlotFreed pushes nothing when a live booking (confirmed, or an unpaid hold still running) already covers the freed start again (`isSlotTaken`), so a rejected receipt never advertises a slot another client is holding. The barber's own actions do not send barber push notices.

## Security and tenant isolation notes

Professional context resolves business and barber ownership ids from Clerk. Barber-owned queries include both. Foreign ids return not-found error (`NOT_FOUND`). Day/create responses omit reservation private reservation secret (`accessToken`) and deposit data. Demo visitor phone numbers are masked. Expired accounts remain readable and can cancel; creation/attendance mutations are blocked.

## Tests that cover it

- `packages/api/src/modules/booking/__tests__/booking.service.test.ts`
- `packages/api/src/modules/booking/__tests__/booking.repository.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/day-agenda-container.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/week-agenda-container.test.tsx`
- `apps/nextjs/e2e/agenda-history.spec.ts`
- `apps/nextjs/e2e/attendance.spec.ts`

## Related ADRs/docs

For client-owned replacement and token preservation, see [rescheduling lifecycle](manage-booking.md#rescheduling-lifecycle).

[Map](../map.md), [module API](../../packages/api/src/modules/booking/README.md), [schedule](schedule-availability.md), [reminders](reminders-notifications.md), [time/overlap ADR](../adr/0004-time-model-and-double-booking.md).
