# Services

## What it does

The barber maintains the services clients may book: name, duration and price. Deactivation hides a service from new bookings without deleting its history.

## Flow

1. `/agenda/servicios` -> ServicesContainer -> `account.me`, then `service.list`.
2. ServiceList opens ServiceFormDialog for create/edit. The form uses shared DB input schemas.
3. `service.create`/`update` -> service service -> service repository -> service table. `setActive` delegates to the same update logic.
4. The container refetches the list after success. `publicBooking.profile` reads only active rows; manual appointment creation also checks active ownership.

```mermaid
flowchart LR
  Screen[ServicesContainer] --> Form[ServiceFormDialog]
  Form --> Router[service.create / update / setActive]
  Router --> Service[Service service]
  Service --> Repo[Scoped repository]
  Repo --> DB[(service)]
  DB --> Public[Active services on public page]
```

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

A missing/foreign update returns NOT_FOUND. A deactivated service remains in the barber list and existing booking joins, but cannot be newly selected by public create/reschedule. New-service validation errors surface through the shared error helper. Demo users can read but not mutate; expired accounts cannot mutate. Manual appointment creation separately requires a persisted duration of at least 5 minutes, so a valid 1-4-minute catalog item cannot be used there.

## Security and tenant isolation notes

The router takes ids from professional context, never ownership fields from form input. Every list/update filters accountId and professionalId. Inserts override ownership with context values. Database composite keys bind a booking to its own barber's service.

## Tests that cover it

- `packages/api/src/modules/service/__tests__/service.service.test.ts`
- `packages/api/src/modules/service/__tests__/service.repository.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/service-form-dialog.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/services-container.test.tsx`
- `apps/nextjs/e2e/services.spec.ts`

## Related ADRs/docs

[Map](../map.md), [agenda](agenda.md), [public booking](public-booking.md), [account model ADR](../adr/0003-accounts-individual-and-shop.md).
