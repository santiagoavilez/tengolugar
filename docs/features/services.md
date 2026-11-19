# Services

## In plain words

The barber lists the work clients can book, with a duration and price for each item. Creating or editing an item changes what can be selected for new appointments. Deactivating it hides it from new bookings without erasing earlier visits. A price change does not rewrite the price saved on existing bookings.

## What it does

The barber maintains the services clients may book: name, duration and price. Deactivation hides a service from new bookings without deleting its history.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open services"] --> B{"Create, edit or toggle availability?"}
B -->|Create or edit| C["Enter name, duration and price"]
C --> D{"Fields accepted?"}
D -->|No| C
D -->|Yes| E["Save"]
B -->|Toggle| E
E --> F{"Owned item and write allowed?"}
F -->|No| G["Show error; keep current list"]
F -->|Yes| H["Refresh catalog; active items appear publicly"]
```

### Implementation trace

1. The service catalog screen first resolves the signed-in account, then uses the catalog query, `service.list`, to display active and inactive items.

2. The editor uses shared validation for name, duration and price. Create, update and active-toggle actions delegate to the catalog service and its ownership-scoped repository.

3. Success refreshes the list. The public profile selects only active services, and manual appointment creation separately checks the selected service is active and owned by this barber.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Service editor
  participant Router as Service router
  participant Service as Catalog service
  participant Repository as Service repository
  participant DB as Postgres

UI->>Router: List catalog
Router->>Service: Resolved account and barber
Service->>Repository: List active and inactive rows
Repository->>DB: Scoped ordered query
DB-->>UI: Catalog through layers
UI->>Router: Create, edit or set active
alt Invalid fields, demo or expired access
  Router-->>UI: Refuse write
else Allowed
  Router->>Service: Validated change
  Service->>Repository: Insert or scoped update
  Repository->>DB: Write service
  alt Missing or foreign update id
    Service-->>UI: Not found
  else Saved
    Service-->>UI: Refetch catalog
  end
end
Note over Service,DB: Catalog changes need no external provider
```

Source trace: `packages/api/src/modules/service/service.router.ts`, `packages/api/src/modules/service/service.service.ts`, `packages/api/src/modules/service/service.repository.ts`.

## Service availability lifecycle

Catalog items are toggled, not hard-deleted by this module. These states concern new selection, not the status of existing appointments. Editing duration or price keeps the current active flag unless that flag is explicitly changed.

```mermaid
stateDiagram-v2
state "Active catalog service" as Active
state "Inactive catalog service" as Inactive
[*] --> Active: Create service with active default
Active --> Inactive: Deactivate
Inactive --> Active: Reactivate
Active --> Active: Edit name, duration or price
Inactive --> Inactive: Edit name, duration or price
```

| Transition                          | Source evidence                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Creation default                    | `packages/db/src/schema/catalog.ts:85`; `packages/api/src/modules/service/service.service.ts:16`                   |
| Active flag toggles and field edits | `packages/api/src/modules/service/service.service.ts:40`; `packages/api/src/modules/service/service.service.ts:24` |

## Key files

| File                                                                      | Role                                                 |
| ------------------------------------------------------------------------- | ---------------------------------------------------- |
| `apps/nextjs/src/app/agenda/_components/services/services-container.tsx`  | List loading, edit state, mutations and refresh.     |
| `apps/nextjs/src/app/agenda/_components/services/service-list.tsx`        | Catalog rows and active-state controls.              |
| `apps/nextjs/src/app/agenda/_components/services/service-form-dialog.tsx` | Name, duration/price chips and steppers.             |
| `packages/api/src/modules/service/service.router.ts`                      | Shared schemas and non-demo mutation guards.         |
| `packages/api/src/modules/service/service.service.ts`                     | CRUD delegation, NOT_FOUND and setActive reuse.      |
| `packages/api/src/modules/service/service.repository.ts`                  | Scoped alphabetical list, insert and guarded update. |
| `packages/db/src/schemas.ts`                                              | SERVICE_MAX_DURATION_MIN and SERVICE_MAX_PRICE.      |

## Business rules and limits

Rule anchors: `packages/db/src/schemas.ts:156`.

- Duration is integer 1-480 minutes. Price is integer 0-1000000 in whole currency units, not cents. Name uses required trimmed text, max 255 characters.
- UI offers duration chips 30/45/60/90 and a 15-minute stepper; the typed exact value is not restricted to those chips. Price step is 500.
- List includes inactive services, ordered by name. There is no hard-delete procedure or per-barber service-count cap in this module.
- A booking stores duration as its start/end and price as a snapshot; editing catalog price does not rewrite past income. Public reservation view still joins the current service display values. Rescheduling uses current active-service duration but preserves booked price.

## Edge cases and failure handling

A missing/foreign update returns not-found error (`NOT_FOUND`). A deactivated service remains in the barber list and existing booking joins, but cannot be newly selected by public create/reschedule. New-service validation errors surface through the shared error helper. Demo users can read but not mutate; expired accounts cannot mutate. Manual appointment creation separately requires a persisted duration of at least 5 minutes, so a valid 1-4-minute catalog item cannot be used there.

## Security and tenant isolation notes

The router takes ids from professional context, never ownership fields from form input. Every list/update filters business ownership id (`accountId`) and barber ownership id (`professionalId`). Inserts override ownership with context values. Database composite keys bind a booking to its own barber's service.

## Tests that cover it

- `packages/api/src/modules/service/__tests__/service.service.test.ts`
- `packages/api/src/modules/service/__tests__/service.repository.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/service-form-dialog.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/services-container.test.tsx`
- `apps/nextjs/e2e/services.spec.ts`

## Related ADRs/docs

[Map](../map.md), [agenda](agenda.md), [public booking](public-booking.md), [account model ADR](../adr/0003-accounts-individual-and-shop.md).
