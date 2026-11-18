# Clients and client record

## What it does

The barber searches the people who have booked with them, opens a visit history and keeps a private note. The same screen includes attendance totals, manual reminders and waitlist notices. There is no separate customer-account registry.

## Flow

1. `/agenda/clientes` -> ClientsContainer -> `account.me` then `booking.clients`.
2. Booking service/repository groups appointment rows into identities and returns name, phone, booking count and latest appointment. ClientList searches the returned list locally.
3. Selecting a row opens ClientRecordContainer -> `clients.record({ clientKey })` -> clients service. Its ClientRecordsPort calls booking.findClientRecord/listClientVisits; its own repository reads account timezone and client_note.
4. ClientRecord edits a draft; explicit `clients.saveNote` resolves the identity again and upserts client_note, or deletes it for an empty note. The container invalidates clients queries on success.

```mermaid
flowchart LR
  Screen[ClientsContainer] --> List[booking.clients]
  List --> Book[(booking)]
  Screen --> Record[ClientRecordContainer]
  Record --> API[clients.record / saveNote]
  API --> Service[Clients service]
  Service --> Port[ClientRecordsPort]
  Port --> Book
  Service --> Repo[Clients repository]
  Repo --> Notes[(client_note)]
```

## Key files

| File                                                                         | Role                                                                              |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/nextjs/src/app/agenda/_components/clients/clients-container.tsx`       | Client selection, search, AttendanceSummary, ReminderSummary and WaitlistSummary. |
| `apps/nextjs/src/app/agenda/_components/clients/client-record-container.tsx` | Fresh fetch on open and explicit note save.                                       |
| `apps/nextjs/src/app/agenda/_components/clients/client-record.tsx`           | Note editor and visit presentation.                                               |
| `packages/api/src/modules/booking/booking.repository.ts`                     | One SQL clientKey expression shared by list/history.                              |
| `packages/api/src/modules/clients/clients.service.ts`                        | Consumer-owned ClientRecordsPort and canonical key resolution.                    |
| `packages/api/src/modules/clients/clients.repository.ts`                     | Scoped note read/delete/upsert and timezone.                                      |
| `packages/db/src/schema/client-note.ts`                                      | Per-professional/client-key uniqueness.                                           |

## Business rules and limits

Rule anchors: `packages/api/src/modules/booking/booking.repository.ts:30`, `packages/api/src/modules/clients/clients.repository.ts:37`.

- Identity is phone digits with punctuation removed. Without digits it is `name:` plus trimmed lowercase name. Two people with the same name and no phone therefore share an identity.
- List counts appointments including cancelled visits and orders by latest startsAt; it is not an attendance count. Blocks do not become clients.
- History includes cancelled appointments, newest first by startsAt/id, with service name, status and booked price (current service fallback for legacy null).
- Notes are trimmed, max 1000 characters. Empty deletes the row. Client key input is 1-260 characters. No autosave or note versioning.
- The note editor waits for a fetch completed after opening before seeding its draft. This avoids seeding from an older cached note; it does not provide multi-editor conflict resolution.

## Edge cases and failure handling

Unknown/foreign identity returns client null, empty note and no visits. Saving one returns NOT_FOUND instead of creating an arbitrary identity. A missing scoped account/timezone returns NOT_FOUND. A conflict upsert that cannot match the owner throws instead of overwriting another owner's note. Demo notes are writable; canonical identities stay internal while masked phones use an opaque `demo:` alias scoped back through the booking port.

## Security and tenant isolation notes

Both procedures require professional context. Client records and notes use accountId AND professionalId. The client cannot select another tenant. The booking port exposes history without public reservation tokens or deposit secrets. These are private barber notes, not public profile content. Expired accounts can read but cannot save.

## Tests that cover it

- `packages/api/src/modules/clients/__tests__/clients.service.test.ts`
- `packages/api/src/modules/clients/__tests__/clients.repository.integration.test.ts`
- `packages/api/src/modules/booking/__tests__/client-history.integration.test.ts`
- `packages/api/src/modules/booking/__tests__/client-record-source.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/client-record.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/clients-container.test.tsx`

## Related ADRs/docs

[Map](../map.md), [agenda](agenda.md), [reminders](reminders-notifications.md), [waitlist](waitlist.md), [account model ADR](../adr/0003-accounts-individual-and-shop.md).
