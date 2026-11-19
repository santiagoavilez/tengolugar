# Manage a booking with its private link

## In plain words

The private reservation link is the client's key to one visit. It shows the time and location and offers cancellation or a new time while the barber's change window is open. A move keeps the same link and booked price, so the client does not need another phone code. An unavailable new time leaves the original reservation intact.

## What it does

Clients open `/reserva/{token}` to see their appointment and location. They can cancel or move it while the cutoff permits. The same link remains valid after rescheduling.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open private visit link"] --> B{"Link found?"}
B -->|No| C["Show unavailable reservation"]
B -->|Yes| D{"Visit changeable?"}
D -->|No| E["Read details without change actions"]
D -->|Yes| F{"Cancel or move?"}
F -->|Cancel| G["Confirm cancellation"]
G --> H["See cancelled status"]
F -->|Move| I["Choose new day and time"]
I --> J{"Server accepts new time?"}
J -->|No| I
J -->|Yes| K["See replacement using same link"]
```

### Implementation trace

1. The private reservation screen loads one token-owned visit through the reservation query, `publicBooking.get`. The result says which actions are currently allowed and whether to show a fresh confirmation or ordinary details.

2. The cancellation action, `publicBooking.cancel`, checks the cutoff again in its guarded database update before publishing any freed-time notice.

3. The new-time query, `publicBooking.rescheduleSlots`, excludes the current visit from blockers. The move action, `publicBooking.reschedule`, validates the choice again.

4. The replacement transaction cancels the old row, releases its token, inserts a new confirmed row with the same token and moves the reminder device. A failure rolls all of that back.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Reservation screen
  participant Router as Public booking router
  participant Service as Public booking service
  participant Repository as Public booking repository
  participant DB as Postgres
  participant Notify as Notice and push providers
  participant Wait as Waitlist hooks

UI->>Router: Read private token
Router->>Service: Get reservation
Service->>Repository: Find token-owned booking and context
Repository->>DB: Join booking, account, barber and service
DB-->>UI: Safe view through layers
UI->>Router: Cancel or reschedule
Router->>Service: Token and optional new start
Service->>Repository: Read and recheck status, cutoff and availability
alt Started, past cutoff or inactive service for move
  Service-->>UI: Refuse, retain original
else Change allowed
  alt Cancellation
    Service->>Repository: Guarded cancel
    Repository->>DB: Update active row within cutoff
  else Move
    Service->>Repository: Replace atomically
    Repository->>DB: Cancel old, release token, insert new, move device
  end
  alt Concurrent change or overlap
    DB-->>UI: Rollback and conflict through layers
  else Success
    DB-->>Service: Changed row through repository
    Service->>Notify: History and bounded push
    Service->>Wait: Offer old time only if freed
    Service-->>UI: Refresh same private link
  end
end
```

Source trace: `packages/api/src/modules/public-booking/public-booking.service.ts`, `packages/api/src/modules/public-booking/public-booking.repository.ts`.

## Rescheduling lifecycle

This diagram follows the reservation link across database rows. A move uses the current service duration and current location, while preserving booked price and the link. The old row is cancelled, not edited into a special rescheduled status. Failed insertion rolls the whole replacement back.

```mermaid
stateDiagram-v2
state "Original active appointment" as Original
state "Old row cancelled; replacement confirmed" as Replaced
state "Cancelled without replacement" as Cancelled
Original --> Replaced: Valid move to a different start commits
Original --> Original: Same start or rejected move
Original --> Cancelled: Eligible cancellation
Replaced --> Replaced: Another valid move replaces current row
```

| Transition                                                  | Source evidence                                                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Original to replacement; replacement to another replacement | `packages/api/src/modules/public-booking/public-booking.service.ts:508`; `packages/api/src/modules/public-booking/public-booking.repository.ts:320` |
| Same-start no-op or failed move keeps original              | `packages/api/src/modules/public-booking/public-booking.service.ts:508`; `packages/api/src/modules/public-booking/public-booking.repository.ts:319` |
| Original to cancelled                                       | `packages/api/src/modules/public-booking/public-booking.service.ts:590`; `packages/api/src/modules/public-booking/public-booking.repository.ts:298` |

## Key files

| File                                                                        | Role                                                                        |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `apps/nextjs/src/app/reserva/[token]/page.tsx`                              | noindex, nofollow and no-referrer metadata.                                 |
| `apps/nextjs/src/app/reserva/[token]/_components/reservation-container.tsx` | Fetch, cancellation confirmation, reschedule state and browser remembering. |
| `apps/nextjs/src/app/reserva/[token]/_components/reservation-view.tsx`      | Presentational booking state and actions.                                   |
| `apps/nextjs/src/app/reserva/[token]/_components/reschedule-panel.tsx`      | Day/time choice and short-cutoff warning.                                   |
| `packages/api/src/modules/public-booking/public-booking.service.ts`         | Token view, cutoff and lifecycle rules.                                     |
| `packages/api/src/modules/public-booking/public-booking.repository.ts`      | Token joins and atomic replacement.                                         |
| `apps/nextjs/src/lib/my-bookings.ts`                                        | At most 20 token/slug pairs in turno:my-bookings.                           |

## Business rules and limits

Rule anchors: `packages/api/src/modules/public-booking/public-booking.service.ts:430`, `packages/api/src/modules/public-booking/public-booking.repository.ts:320`.

- Upcoming means confirmed/live hold and starts strictly after now. A passed cancellation cutoff does not make a booking disappear.
- Default cutoff 0 hours: changes allowed until start. Boundary uses visit start time (`startsAt`) >= now + cutoff, plus visit start time (`startsAt`) > now.
- UI offers 14 days; API date horizon is 60 days. Rescheduling uses the current active service duration, keeps booked price (fallback to current price for legacy null), and snapshots the current location.
- Same-start reschedule is a no-op after changeability/access/service checks. Replacement bypasses the two-upcoming phone cap because count does not grow.
- Cancel/reschedule share the 20/IP/hour bucket. Changing a booking needs its token, not a new phone code.

## Edge cases and failure handling

Already-cancelled cancel returns its view without another hook. Started/completed/no-show or expired hold cannot change. A losing concurrent replacement returns conflict error (`CONFLICT`) and rolls back token release/cancellation. Inactive service prevents rescheduling, not reading the old booking. New overlap rolls back the replacement. The reminder device row moves, but the new booking does not copy the old booking.reminderSentAt/reminderChannel claim. It can therefore become eligible for a later reminder. Legacy legacy device send timestamp (`booking_reminder.sentAt`) is not the sending authority. Only a fully non-overlapping move triggers the old-slot hook. Expired account still permits get/cancel, but not reschedule. Remembered-visit list (`MyBookings`) forgets not-found error (`NOT_FOUND`) or explicitly non-upcoming bookings, not transient load failures.

## Security and tenant isolation notes

The token is the only client credential; anyone holding it can read/change that booking. Token lookup derives account/barber; subsequent updates include both plus id/status/cutoff. The public response omits phone, tenant/barber/booking ids, private reservation secret (`accessToken`) and deposit fields. The service response's service price comes from the joined service, while income calculations use the booked-price snapshot. Page metadata prevents indexing/referrer sharing; analytics redacts reservation URLs.

## Tests that cover it

- `packages/api/src/modules/public-booking/__tests__/reschedule.service.test.ts`
- `packages/api/src/modules/public-booking/__tests__/public-booking.repository.integration.test.ts`
- `apps/nextjs/src/app/reserva/[token]/__tests__/reservation-container.test.tsx`
- `apps/nextjs/src/app/[slug]/__tests__/my-bookings.test.tsx`
- `apps/nextjs/e2e/reschedule.spec.ts`

Tests are listed as coverage sources, not as a claim they were run for this documentation change.

## Related ADRs/docs

[Map](../map.md), [public booking](public-booking.md), [reminders](reminders-notifications.md), [time/overlap ADR](../adr/0004-time-model-and-double-booking.md).
