# Manage a booking with its private link

## What it does

Clients open `/reserva/{token}` to see their appointment and location. They can cancel or move it while the cutoff permits. The same link remains valid after rescheduling.

## Flow

1. The page passes token and `nuevo === "1"` into ReservationContainer. It calls `publicBooking.get`; the repository joins the token-owned appointment to account, barber and service.
2. The service returns isUpcoming, canCancel, canReschedule and cutoff hours. Fresh/upcoming bookings render Confirmation; otherwise ReservationView renders the lifecycle and available actions.
3. `publicBooking.cancel` checks the cutoff again in the guarded UPDATE. Successful change records a notice/push and runs the freed-slot hook.
4. `rescheduleSlots` excludes the current booking from slot blocking. `reschedule` revalidates the selected start. The repository cancels the old row, releases its token, inserts the replacement with the same token and moves booking_reminder in one transaction.

```mermaid
flowchart LR
  Link[Reservation token] --> Get[publicBooking.get]
  Get --> View[Confirmation / ReservationView]
  View --> Cancel[cancel]
  View --> Slots[rescheduleSlots]
  Slots --> Move[reschedule]
  Move --> Tx[Cancel old and insert new atomically]
  Tx --> Same[Same token / reminder follows]
  Cancel --> Freed[Notice and freed-slot hook]
```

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
- Default cutoff 0 hours: changes allowed until start. Boundary uses startsAt >= now + cutoff, plus startsAt > now.
- UI offers 14 days; API date horizon is 60 days. Rescheduling uses the current active service duration, keeps booked price (fallback to current price for legacy null), and snapshots the current location.
- Same-start reschedule is a no-op after changeability/access/service checks. Replacement bypasses the two-upcoming phone cap because count does not grow.
- Cancel/reschedule share the 20/IP/hour bucket. Changing a booking needs its token, not a new phone code.

## Edge cases and failure handling

Already-cancelled cancel returns its view without another hook. Started/completed/no-show or expired hold cannot change. A losing concurrent replacement returns CONFLICT and rolls back token release/cancellation. Inactive service prevents rescheduling, not reading the old booking. New overlap rolls back the replacement. The reminder device row moves, but the new booking does not copy the old booking.reminderSentAt/reminderChannel claim. It can therefore become eligible for a later reminder. Legacy booking_reminder.sentAt is not the sending authority. Only a fully non-overlapping move triggers the old-slot hook. Expired account still permits get/cancel, but not reschedule. MyBookings forgets NOT_FOUND or explicitly non-upcoming bookings, not transient load failures.

## Security and tenant isolation notes

The token is the only client credential; anyone holding it can read/change that booking. Token lookup derives account/barber; subsequent updates include both plus id/status/cutoff. The public response omits phone, tenant/barber/booking ids, accessToken and deposit fields. The service response's service price comes from the joined service, while income calculations use the booked-price snapshot. Page metadata prevents indexing/referrer sharing; analytics redacts reservation URLs.

## Tests that cover it

- `packages/api/src/modules/public-booking/__tests__/reschedule.service.test.ts`
- `packages/api/src/modules/public-booking/__tests__/public-booking.repository.integration.test.ts`
- `apps/nextjs/src/app/reserva/[token]/__tests__/reservation-container.test.tsx`
- `apps/nextjs/src/app/[slug]/__tests__/my-bookings.test.tsx`
- `apps/nextjs/e2e/reschedule.spec.ts`

Tests are listed as coverage sources, not as a claim they were run for this documentation change.

## Related ADRs/docs

[Map](../map.md), [public booking](public-booking.md), [reminders](reminders-notifications.md), [time/overlap ADR](../adr/0004-time-model-and-double-booking.md).
