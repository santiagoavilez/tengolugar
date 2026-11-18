# Schedule and availability

## What it does

The barber defines recurring working hours, breaks and days away. Clients see slots that fit the selected service. The barber also sets how long before a visit clients may cancel or move it.

## Flow

1. `/agenda/horarios` mounts ScheduleContainer and CancellationWindowContainer. The first loads `schedule.getWeekly` and `listExceptions`; the second reads `account.me`.
2. WeekEditor produces rows for `schedule.setWeekly`. The schedule service refuses overlapping rows. The repository deletes/reinserts only this barber's week in one transaction.
3. ExceptionFormDialog sends `schedule.createException`; ExceptionList sends `deleteException`. The repository locks the professional schedule and checks booking before writing schedule_exception.
4. CancellationWindowContainer saves `account.updateSettings`. Account service/repository update account.cancellationWindowHours.
5. Public `slots`/`create` read weekly_schedule, schedule_exception and booking through the public-booking repository. `computeProfessionalSlots` computes candidate instants; booking insertion still relies on database overlap enforcement.

```mermaid
flowchart LR
  Editor[WeekEditor] --> Set[schedule.setWeekly]
  Form[ExceptionFormDialog] --> Ex[schedule.createException]
  Set --> Repo[Schedule repository]
  Ex --> Repo
  Repo --> Tables[(weekly_schedule / schedule_exception)]
  Tables --> Public[Public booking service]
  Bookings[(booking)] --> Public
  Public --> Engine[computeProfessionalSlots]
  Engine --> Grid[Client SlotGrid]
  Grid --> Create[Revalidate and insert]
```

## Key files

| File                                                                      | Role                                                                           |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `apps/nextjs/src/app/agenda/_components/schedule/schedule-container.tsx`  | Week draft, exception range, saves and errors.                                 |
| `apps/nextjs/src/app/agenda/_components/schedule/week-editor.tsx`         | Working-day editor.                                                            |
| `apps/nextjs/src/app/agenda/_components/schedule/cancellation-window.tsx` | Account cutoff setting.                                                        |
| `packages/api/src/modules/schedule/schedule.service.ts`                   | Weekly overlap validation and exception error mapping.                         |
| `packages/api/src/modules/schedule/schedule.repository.ts`                | Atomic week replacement, scoped exception queries and reciprocal booking lock. |
| `packages/api/src/modules/availability/domain/professional-slots.ts`      | Pure per-barber slot calculation.                                              |
| `packages/api/src/modules/availability/domain/open-status.ts`             | Working-now badge and next opening.                                            |
| `packages/db/src/schemas.ts`                                              | Weekly/exception/settings bounds.                                              |

## Business rules and limits

Rule anchors: `packages/api/src/modules/availability/domain/professional-slots.ts:50`, `packages/api/src/modules/schedule/schedule.repository.ts:84`.

- Weekday 0 = Sunday through 6 = Saturday. Minutes range 0-1440; start < end. Up to 70 rows per weekly replacement. Empty rows clear the week.
- Same-day shifts may touch but not overlap. Slot fit requires one shift; touching shifts do not merge for slot computation. Open-status display does merge touching open ranges.
- Exceptions are break, day_off or vacation with absolute start/end instants. Queries use half-open overlap. The UI lists the next 90 local days and updates its date every 60000 ms/on visibility change.
- Slot grid is aligned to local midnight. With a 30-minute step, a 09:15 shift first offers 09:30. Slot must end inside its shift and avoid all exceptions and blocking bookings.
- Confirmed rows and pending deposits with null/future holdExpiresAt block. Cancelled/completed/no_show and expired holds do not block the engine.
- Earliest slot is now + minLeadMinutes, inclusive. Account default step 30; professional default lead 30 minutes. Settings schema permits slotStepMin 5-240; professional schema permits lead 0-10080 minutes.
- Account zone is IANA, default `America/Argentina/Buenos_Aires`. Spring DST missing times are skipped. Repeated times are offered once at the first occurrence; the engine does not offer the repeated hour twice.
- Open status searches the next 7 days. A busy calendar may still be "open": the badge uses shifts/exceptions, not bookings.
- Cancellation cutoff defaults to 0 hours; schema permits 0-32767 hours. The public API, not the input control, enforces it.

## Edge cases and failure handling

An invalid date, timezone, nonpositive step/duration or negative lead throws AvailabilityInputError. Missing shifts yields no slots. A failed weekly insert rolls back deletion. Exception creation refuses overlapping active appointments/blocks or live holds, but ignores expired holds and completed history. Exception insertion and client booking insertion share `schedule:{accountId}:{professionalId}` advisory lock before reciprocal reads. Manual barber creation may intentionally override an exception. Foreign exception deletion is NOT_FOUND. These protections depend on repository transactions; arbitrary SQL writers must follow the same protocol.

## Security and tenant isolation notes

Schedule procedures require professional context. All week/exception reads and deletes filter accountId and professionalId. Ownership fields never come from browser inputs. The pure engine holds no credentials or database access. The database exclusion is the final double-booking guarantee; a previously displayed slot is only a proposal.

## Tests that cover it

- `packages/api/src/modules/schedule/__tests__/schedule.service.test.ts`
- `packages/api/src/modules/schedule/__tests__/schedule.repository.integration.test.ts`
- `packages/api/src/modules/availability/domain/__tests__/professional-slots.test.ts`
- `packages/api/src/modules/availability/domain/__tests__/open-status.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/schedule-container.test.tsx`
- `apps/nextjs/e2e/schedule.spec.ts`

## Related ADRs/docs

[Map](../map.md), [engine README](../../packages/api/src/modules/availability/README.md), [time model ADR](../adr/0004-time-model-and-double-booking.md), [booking](public-booking.md).
