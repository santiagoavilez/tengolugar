# Booking module

Owns the barber's appointments, blocks, attendance, income summaries and appointment-derived client identities. Public booking composes this repository for the same insertion/overlap semantics; it does not call the barber router as a client.

Conventions: [API guidance](../../../CLAUDE.md). User flows: [agenda](../../../../../docs/features/agenda.md), [clients](../../../../../docs/features/clients.md), [reminders](../../../../../docs/features/reminders-notifications.md).

## Component wiring

The booking service owns barber actions and depends on one repository plus a small waitlist contract. The public booking module reuses the repository, not the barber router. Client history is exposed as a consumer-owned port so the clients module does not import booking internals.

```mermaid
flowchart LR
  Router["Booking router: composition root"] --> S["Booking service"]
  S --> RPort["BookingRepository"]
  RPort --> Repo["Booking repository"]
  Repo --> DB["Postgres: booking, service, schedule and reminders"]
  S --> WPort["WaitlistHooks"]
  WPort --> Wait["Waitlist router adapters and service"]
  Wait --> WRepo["Waitlist repository"]
  WRepo --> DB
  Clock["Injected now: system clock default"] --> S
  Clients["Clients service"] --> CPort["ClientRecordsPort: findClient"]
  CPort --> Adapter["Booking router: clientRecords adapter"]
  Adapter --> S
  Public["Public booking repository"] -.->|Shared insertion protocol| Repo
```

Evidence: `packages/api/src/modules/booking/booking.router.ts`, `packages/api/src/modules/booking/booking.service.ts`, `packages/api/src/modules/booking/booking.repository.ts`, `packages/api/src/modules/clients/clients.service.ts`. The clock is an injected function, not a persistence dependency. Professional cancellation may notify an eligible client through the injected WhatsApp sender, after the row is committed.

## Service public API

Factory: `createBookingService` in `packages/api/src/modules/booking/booking.service.ts`. Router inputs are parsed with `packages/db/src/schemas.ts`.

| Function                                                         | Guarantee                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| day(accountId, professionalId, date, clerkUserId?)               | Account-local day projection: weekly ranges minus exceptions, noncancelled/nonexpired-hold booking views and start-day income. Masks demo visitor phones; omits accessToken/deposit data.                                                                        |
| createBlock(accountId, professionalId, clerkUserId, input)       | Confirmed block with no service; may sit outside open hours or in own exception, but active booking overlaps conflict.                                                                                                                                           |
| createAppointment(accountId, professionalId, clerkUserId, input) | Requires own active service and 5-720-minute persisted duration. Computes end and snapshots price/location. End <= now means completed history; otherwise confirmed. No public token. Returns overlapWarning.                                                    |
| cancel(accountId, professionalId, id, reason?, clerkUserId?)     | Idempotent cancellation with optional reason; finished statuses refused. Guarded update/re-read handles races. After commit, calls the freed-slot hook and may claim and send the client notice. Returns `{ id, status, noticeSent }`. No client cutoff applies. |
| markAttendance(accountId, professionalId, id, status)            | Only started appointments in confirmed/completed/no_show can be marked completed/no_show. Corrections remain possible.                                                                                                                                           |
| attendanceStats(accountId, professionalId, from, to)             | Local `[from,to)` start-date no-show counts, lost booked-price amount, marked-only rates split at 48-hour lead and started unmarked count.                                                                                                                       |
| incomeSummary(accountId, professionalId, from, to)               | Same start-date income rule as day: no-show excluded from expected; completed counted as collected.                                                                                                                                                              |
| reminderList(accountId, professionalId, clerkUserId?)            | Tomorrow's local manual contacts: phone, no reminder claim/device, active/live booking, at least 48-hour booking lead. Masks demo phones.                                                                                                                        |
| markReminderSent(accountId, professionalId, id)                  | Claims whatsapp_manual only without previous claim or push device; repeat tap returns existing state. Does not send a message itself.                                                                                                                            |
| clients(accountId, professionalId, clerkUserId?)                 | Appointment-derived grouped identities/count/latest start; includes cancellations, masks demo phones/keys.                                                                                                                                                       |
| findClientRecord(accountId, professionalId, key, clerkUserId?)   | Internal ClientRecordsPort provider: resolves transport identity to canonical key and scoped visits without reservation secrets.                                                                                                                                 |

## Ports and shared persistence

- BookingRepository supplies all DB reads and guarded writes. Services receive it through the factory.
- WaitlistHooks calls onBooked only for nonhistorical manual appointments and onSlotFreed only for successful appointment cancellation. Default is NO_WAITLIST; router wires the real hooks.
- Injected now defaults to new Date and controls historical/attendance/hold rules.
- Router exports clientRecords as the small consumer-owned ClientRecordsPort for the clients module.
- `insertBooking` is a shared repository API: optional guard and after callbacks run inside its transaction. Public booking uses them for phone cap and replacement/reminder move.

## Invariants

1. Router ownership ids come from professional context. Barber-owned reads/writes filter both accountId and professionalId; account-wide timezone/location lookup uses the resolved account id.
2. Local midnights define day/range windows. Price snapshots, not later catalog edits, drive income; legacy null price falls back to current service price.
3. Normal insertion takes schedule advisory lock, executes optional guard, rejects exceptions only for client-originated rows, cleans overlapping expired holds, inserts and runs after hook. All roll back together on failure.
4. Database booking_no_overlap excludes overlapping confirmed/pending rows. 23P01 maps to CONFLICT, not a select-then-insert guarantee.
5. Historical completed inserts bypass exclusion, do not clean holds, and return a warning for other overlaps. Identical confirmed/completed visit retry returns its row under the schedule lock instead of duplicating history. createdAt remains real insertion time.
6. Manual overrides do not make client exception checks optional. Exception insertion shares the same lock and refuses live-booking overlap.
7. Active statuses cannot be overwritten by blind cancel/attendance. The UPDATE predicates preserve race behavior.
8. Expired-account queries/cancel remain permitted. Other mutations go through the default access gate. Barber manual actions do not send barber push to themselves.

## Evidence

- `packages/api/src/modules/booking/__tests__/booking.service.test.ts`
- `packages/api/src/modules/booking/__tests__/booking.repository.integration.test.ts`
- `packages/api/src/modules/booking/__tests__/booking.router.test.ts`
- `packages/api/src/modules/booking/__tests__/client-history.integration.test.ts`
