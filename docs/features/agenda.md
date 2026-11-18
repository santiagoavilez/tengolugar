# Barber agenda and attendance

## What it does

The barber sees appointments, blocks and exceptions by day or week. They can add a client manually, block time, cancel a booking and record attendance. Day, month and client summaries show expected income, collected income and no-shows.

## Flow

1. `/agenda` mounts AgendaContainer. `account.me` chooses onboarding or AgendaViews. `?vista=semana` selects the week; `?fecha=YYYY-MM-DD` selects the date.
2. DayAgendaContainer calls `booking.day`, `service.list` and `schedule.getWeekly`. WeekAgendaContainer reads days through the same `booking.day` endpoint, not a separate week service.
3. The booking service builds local midnights in the account zone. The repository reads account, weekly_schedule, schedule_exception and booking, joining service and booking_reminder. The service subtracts exceptions from working ranges and projects explicit booking data.
4. CreateDialog submits `booking.createAppointment` or `createBlock`. The service validates the service/duration and snapshots price/location. The shared repository transaction inserts booking and handles expired holds and conflicts.
5. BookingSheet sends `booking.cancel`, `markAttendance` or `markReminderSent`. Successful edits invalidate agenda/summary queries. MonthSummary uses `incomeSummary`; AttendanceSummary uses `attendanceStats`.

```mermaid
flowchart TD
  Agenda[AgendaContainer] --> Account[account.me]
  Account --> Views[AgendaViews]
  Views --> Day[DayAgendaContainer]
  Views --> Week[WeekAgendaContainer]
  Day --> Query[booking.day]
  Week --> Query
  Query --> Service[Booking service]
  Service --> Repo[Booking repository]
  Repo --> DB[(booking / schedule / service / reminder)]
  Day --> Create[CreateDialog]
  Day --> Detail[BookingSheet]
  Create --> Write[createAppointment / createBlock]
  Detail --> Change[cancel / markAttendance]
  Write --> Service
  Change --> Service
```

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
- An appointment whose end is <= now is inserted completed with attendanceMarkedAt; one still in progress remains confirmed. No maximum historical age. Historical entries get no public token or automatic confirmation/reminder creation and skip the onBooked hook.
- A matching historical retry returns an existing confirmed/completed row, rather than duplicating history. A different overlap produces `overlapWarning: true` and a non-blocking toast.
- Day bookings omit cancelled and expired pending holds. Completed/no-show rows remain visible. Open ranges describe schedule minus exceptions, not schedule minus bookings.
- Attendance can be marked once an appointment starts, and corrected later between completed/no_show. Blocks, cancelled appointments and pending deposits are refused.
- Income counts appointments starting in the range; no-shows are excluded from expected clients/income. Collected means completed, not payment processing. Booked price falls back to the current service price only for legacy null snapshots.
- Attendance groups use a 48-hour booking lead threshold. No-show rates count marked appointments only; started confirmed visits are reported as unmarked. Range endpoints are local days with exclusive `to`; input caps the range at 366 days (MAX_STATS_DAYS in the shared schema).

## Edge cases and failure handling

Postgres SQLSTATE 23P01 becomes CONFLICT. Normal inserts cancel only overlapping expired holds inside the same transaction; failure rolls cleanup back. Historical entries do not clean holds. Cancellation is idempotent, but completed/no_show cannot be cancelled. Concurrent cancellation/attendance uses guarded updates and re-read/refusal, not blind overwrite. Cancelling an appointment invokes waitlist.onSlotFreed; cancelling a block does not. The barber's own actions do not send barber push notices.

## Security and tenant isolation notes

Professional context resolves accountId/professionalId from Clerk. Barber-owned queries include both. Foreign ids return NOT_FOUND. Day/create responses omit reservation accessToken and deposit data. Demo visitor phone numbers are masked. Expired accounts remain readable and can cancel; creation/attendance mutations are blocked.

## Tests that cover it

- `packages/api/src/modules/booking/__tests__/booking.service.test.ts`
- `packages/api/src/modules/booking/__tests__/booking.repository.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/day-agenda-container.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/week-agenda-container.test.tsx`
- `apps/nextjs/e2e/agenda-history.spec.ts`
- `apps/nextjs/e2e/attendance.spec.ts`

## Related ADRs/docs

[Map](../map.md), [module API](../../packages/api/src/modules/booking/README.md), [schedule](schedule-availability.md), [reminders](reminders-notifications.md), [time/overlap ADR](../adr/0004-time-model-and-double-booking.md).
