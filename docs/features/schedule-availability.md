# Schedule and availability

## In plain words

The barber sets recurring shifts and removes particular breaks, days off or vacations from them. Clients then see only proposed times that fit the chosen service and do not overlap blocking visits. The barber also sets the deadline for clients to cancel or move a visit. A new exception cannot silently cover an active visit, and a displayed free time is checked again when booked.

## What it does

The barber defines recurring working hours, breaks and days away. Clients see slots that fit the selected service. The barber also sets how long before a visit clients may cancel or move it.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open working hours"] --> B{"Edit week or time away?"}
B -->|Week| C["Set shifts and save"]
C --> D{"Shifts valid and non-overlapping?"}
D -->|No| C
D -->|Yes| E["New hours become booking basis"]
B -->|Time away| F["Choose break, day off or vacation"]
F --> G{"Overlaps active visit or block?"}
G -->|Yes| H["Resolve booking conflict first"]
H --> F
G -->|No| E
E --> I["Client chooses service and day"]
I --> J{"Any fitting free times?"}
J -->|No| K["Choose another day"]
K --> I
J -->|Yes| L["Choose time; server checks again on booking"]
```

### Implementation trace

1. The hours screen loads weekly shifts and time-away intervals; the client-change deadline editor reads the account settings.

2. The weekly save action, `schedule.setWeekly`, rejects overlapping shifts, then replaces this barber's week in a transaction. The exception actions create or delete specific intervals; creation shares the booking schedule lock and refuses active overlaps.

3. The settings action, `account.updateSettings`, saves the cancellation window on the business account.

4. The public booking service reads shifts, time away and bookings and passes plain inputs to the free-time calculation, `computeProfessionalSlots`. The result is advisory: insertion revalidates and the database prevents concurrent double booking.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Hours editor or slot picker
  participant Router as Schedule or public booking router
  participant Service as Schedule or public booking service
  participant Repository as Scoped schedule or booking repository
  participant DB as Postgres
  participant Engine as Pure availability calculation

UI->>Router: Save shifts or exception
Router->>Service: Validated owned input
alt Overlapping weekly shifts
  Service-->>UI: Validation error
else Valid input
  Service->>Repository: Replace week or insert exception
  Repository->>DB: Transaction, exception locks schedule and checks bookings
  alt Exception overlaps live booking
    Repository-->>UI: Conflict through service
  else Saved
    Service-->>UI: Refresh schedule
  end
end
UI->>Router: Slots for service and local day
Router->>Service: Resolve barber and active service
Service->>Repository: Read hours and blockers
Repository->>DB: Scoped reads
DB-->>Service: Snapshot through repository
Service->>Engine: Duration, grid, lead, timezone and injected now
Engine-->>Service: Sorted instants or invalid-input error
Service-->>UI: Available starts or no slots
Note over Engine,DB: Engine has no storage, insertion and exclusion remain authoritative
```

Source trace: `packages/api/src/modules/schedule/schedule.service.ts`, `packages/api/src/modules/schedule/schedule.repository.ts`, `packages/api/src/modules/availability/domain/professional-slots.ts`, `packages/api/src/modules/public-booking/public-booking.service.ts`.

## Time-away lifecycle

Exceptions are concrete intervals, not recurring weekly shifts. Passing their end changes whether they affect a calculation, not a stored status. Removal deletes the interval; there is no draft or approval stage.

```mermaid
stateDiagram-v2
state "No exception row" as Absent
state "Saved time-away interval" as Saved
Absent --> Saved: Valid creation without live booking conflict
Saved --> Absent: Barber deletes owned exception
Saved --> Saved: Time passes; stored interval remains
```

| Transition                                               | Source evidence                                                                                                                        |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Create only after conflict check                         | `packages/api/src/modules/schedule/schedule.repository.ts:84`                                                                          |
| Delete owned interval                                    | `packages/api/src/modules/schedule/schedule.repository.ts:120`                                                                         |
| Only overlapping intervals affect slots; no expiry write | `packages/api/src/modules/availability/domain/professional-slots.ts:66`; `packages/api/src/modules/schedule/schedule.repository.ts:69` |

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
- Exceptions are break, day-off exception kind (`day_off`) or vacation with absolute start/end instants. Queries use half-open overlap. The UI lists the next 90 local days and updates its date every 60000 ms/on visibility change.
- Slot grid is aligned to local midnight. With a 30-minute step, a 09:15 shift first offers 09:30. Slot must end inside its shift and avoid all exceptions and blocking bookings.
- Confirmed rows and pending deposits with null/future hold deadline (`holdExpiresAt`) block. Cancelled/completed/no_show and expired holds do not block the engine.
- Earliest slot is now + minimum booking lead in minutes (`minLeadMinutes`), inclusive. Account default step 30; professional default lead 30 minutes. Settings schema permits slot grid step in minutes (`slotStepMin`) 5-240; professional schema permits lead 0-10080 minutes.
- Account zone is IANA, default `America/Argentina/Buenos_Aires`. Spring DST missing times are skipped. Repeated times are offered once at the first occurrence; the engine does not offer the repeated hour twice.
- Open status searches the next 7 days. A busy calendar may still be "open": the badge uses shifts/exceptions, not bookings.
- Cancellation cutoff defaults to 0 hours; schema permits 0-32767 hours. The public API, not the input control, enforces it.

## Edge cases and failure handling

An invalid date, timezone, nonpositive step/duration or negative lead throws invalid availability input error (`AvailabilityInputError`). Missing shifts yields no slots. A failed weekly insert rolls back deletion. Exception creation refuses overlapping active appointments/blocks or live holds, but ignores expired holds and attended historical visits (`completed`). Exception insertion and client booking insertion share a per-business and barber advisory lock (key: `schedule:{accountId}:{professionalId}`) before reciprocal reads. Manual barber creation may intentionally override an exception. Foreign exception deletion is not-found error (`NOT_FOUND`). These protections depend on repository transactions; arbitrary SQL writers must follow the same protocol.

## Security and tenant isolation notes

Schedule procedures require professional context. All week/exception reads and deletes filter business ownership id (`accountId`) and barber ownership id (`professionalId`). Ownership fields never come from browser inputs. The pure engine holds no credentials or database access. The database exclusion is the final double-booking guarantee; a previously displayed slot is only a proposal.

## Tests that cover it

- `packages/api/src/modules/schedule/__tests__/schedule.service.test.ts`
- `packages/api/src/modules/schedule/__tests__/schedule.repository.integration.test.ts`
- `packages/api/src/modules/availability/domain/__tests__/professional-slots.test.ts`
- `packages/api/src/modules/availability/domain/__tests__/open-status.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/schedule-container.test.tsx`
- `apps/nextjs/e2e/schedule.spec.ts`

## Related ADRs/docs

[Map](../map.md), [engine README](../../packages/api/src/modules/availability/README.md), [time model ADR](../adr/0004-time-model-and-double-booking.md), [booking](public-booking.md).
