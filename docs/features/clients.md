# Clients and client record

## In plain words

The barber sees people derived from appointment history, rather than a separate register of customer accounts. Searching and selecting a person opens their visits and a private note. Saving is explicit; clearing the note removes it. Two phone-less people with the same normalized name share a record, so the list is not proof of a unique real-world identity.

## What it does

The barber searches the people who have booked with them, opens a visit history and keeps a private note. The same screen includes attendance totals, manual reminders and waitlist notices. There is no separate customer-account registry.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open clients"] --> B["Search names or phones"]
B --> C["Open a client record"]
C --> D{"Record found?"}
D -->|No| E["Show missing client or load error"]
D -->|Yes| F["Read visits and edit private note"]
F --> G["Save explicitly"]
G --> H{"Save succeeds?"}
H -->|No| F
H -->|Yes| I["See saved note; empty text removes it"]
```

### Implementation trace

1. The clients screen loads the signed-in account and the client-list query, `booking.clients`. That query groups appointment history into identities, then the browser searches the returned names and phones locally.

2. Opening a person calls the private-record query, `clients.record`. Its service asks the booking-history contract, `ClientRecordsPort`, for a canonical identity and visits, and its own repository for the timezone and note.

3. Saving calls the explicit note action, `clients.saveNote`, which resolves the identity again before writing. An empty note deletes the stored row; a successful save refreshes client queries.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Client record
  participant Router as Clients router
  participant Service as Clients service
  participant Repository as Clients repository
  participant DB as Postgres
  participant Booking as Booking client-record port

UI->>Router: Read record by client key
Router->>Service: Account, barber and key
Service->>Repository: Read timezone
Repository->>DB: Scoped account lookup
Service->>Booking: Resolve canonical client and visits
Booking->>DB: Scoped history through booking repository
alt No client identity
  Service-->>UI: Empty record
else Found
  Service->>Repository: Read note for canonical key
  Repository->>DB: Scoped lookup
  Service-->>UI: Visits and note without reservation secrets
end
UI->>Router: Save note
Router->>Service: Validated length and key
Service->>Booking: Resolve identity again
alt Missing identity
  Service-->>UI: Not found, no arbitrary client creation
else Found
  Service->>Repository: Upsert trimmed note or delete empty note
  Repository->>DB: Scoped write
  Service-->>UI: Refresh queries
end
```

Source trace: `packages/api/src/modules/clients/clients.service.ts`, `packages/api/src/modules/clients/clients.repository.ts`, `packages/api/src/modules/booking/booking.router.ts`.

## Private note lifecycle

The note belongs to the barber and a canonical identity derived from bookings. Saving does not create a customer account. There is no autosave, revision history or concurrent-editor merge.

```mermaid
stateDiagram-v2
state "No stored note" as Empty
state "Saved private note" as Saved
Empty --> Saved: Save nonempty text for known client
Saved --> Saved: Save edited text
Saved --> Empty: Save empty text
```

| Transition                           | Source evidence                                             |
| ------------------------------------ | ----------------------------------------------------------- |
| Create, edit or delete note          | `packages/api/src/modules/clients/clients.repository.ts:37` |
| Known identity required before write | `packages/api/src/modules/clients/clients.service.ts:65`    |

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
- List counts appointments including cancelled visits and orders by latest visit start time (`startsAt`); it is not an attendance count. Blocks do not become clients.
- History includes cancelled appointments, newest first by startsAt/id, with service name, status and booked price (current service fallback for legacy null).
- Notes are trimmed, max 1000 characters. Empty deletes the row. Client key input is 1-260 characters. No autosave or note versioning.
- The note editor waits for a fetch completed after opening before seeding its draft. This avoids seeding from an older cached note; it does not provide multi-editor conflict resolution.

## Edge cases and failure handling

Unknown/foreign identity returns client null, empty note and no visits. Saving one returns not-found error (`NOT_FOUND`) instead of creating an arbitrary identity. A missing scoped account/timezone returns not-found error (`NOT_FOUND`). A conflict upsert that cannot match the owner throws instead of overwriting another owner's note. Demo notes are writable; canonical identities stay internal while masked phones use an opaque `demo:` alias scoped back through the booking port.

## Security and tenant isolation notes

Both procedures require professional context. Client records and notes use business ownership id (`accountId`) AND barber ownership id (`professionalId`). The client cannot select another tenant. The booking port exposes history without public reservation tokens or deposit secrets. These are private barber notes, not public profile content. Expired accounts can read but cannot save.

## Tests that cover it

- `packages/api/src/modules/clients/__tests__/clients.service.test.ts`
- `packages/api/src/modules/clients/__tests__/clients.repository.integration.test.ts`
- `packages/api/src/modules/booking/__tests__/client-history.integration.test.ts`
- `packages/api/src/modules/booking/__tests__/client-record-source.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/client-record.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/clients-container.test.tsx`

## Related ADRs/docs

[Map](../map.md), [agenda](agenda.md), [reminders](reminders-notifications.md), [waitlist](waitlist.md), [account model ADR](../adr/0003-accounts-individual-and-shop.md).
