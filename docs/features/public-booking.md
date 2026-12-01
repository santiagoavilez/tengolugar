# Public booking page and flow

## In plain words

A client opens a barber's page without signing up, checks the services and chooses a free time. They provide a name and WhatsApp number, proving the number with a code when required. If someone else takes the time first, the client chooses again without losing the contact details. Success opens a private reservation link and adds the appointment to the barber's agenda; notifications are a separate best-effort step.

## What it does

A visitor opens a barber's link without creating an account. They see services, photos, hours and location, then select a service and a free time. A successful booking opens a private management link.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open barber page"] --> B{"Services and booking access available?"}
B -->|No| C["See contact or unavailable message"]
B -->|Yes| D["Choose service, day and free time"]
D --> E["Enter name and WhatsApp; verify if asked"]
E --> F{"Code or proof accepted?"}
F -->|No| E
F -->|Yes or not required| G["Confirm"]
G --> H{"Time still free and phone limit allows?"}
H -->|No| D
H -->|Yes| I["Keep private reservation link"]
```

### Implementation trace

1. The barber's public page loads active services, working hours, location and photos through the profile query, `publicBooking.profile`.

2. The client chooses a service and day; the available-times query reads schedule and bookings and calculates fitting starts without reserving them: `publicBooking.weekSlots` returns a whole week (Monday to Sunday, each day `open`, `full` "Sin turnos", `closed` "No atiende" or `unavailable`) for the public page, and `publicBooking.slots` one day (reschedule).

3. The create-booking action, `publicBooking.create`, checks business access, any required phone proof and the current slot again. Its repository locks the phone cap and shares the booking insertion transaction for expired-hold cleanup and overlap protection.

4. After the save, a durable barber notice, optional push and a matching waitlist closure run. The browser opens the returned private reservation link; a notice failure cannot undo the saved visit.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Booking page
  participant Router as Public booking router
  participant Service as Public booking service
  participant Repository as Composed booking repository
  participant DB as Postgres
  participant Verify as Phone verification service
  participant Notify as Notice and push providers
  participant Wait as Waitlist hooks

UI->>Router: Load profile and request slots
Router->>Service: Validated slug, service and day
Service->>Repository: Read profile, service, hours and blockers
Repository->>DB: Account-scoped reads
DB-->>Service: Facts through repository
Service-->>UI: Profile and calculated slots
UI->>Router: Create with contact and optional proof
Router->>Service: Parsed request
opt Phone proof required
  Service->>Verify: Check owner, phone, proof and expiry
end
alt Missing proof, expired access or invalid service
  Service-->>UI: Refuse before insertion
else Eligible request
  Service->>Repository: Revalidate and insert with phone cap
  Repository->>DB: Lock, clean expired overlapping holds and insert
  alt Concurrent overlap or phone cap reached
    DB-->>Repository: Roll back
    Repository-->>UI: Conflict or limit error through service
  else Committed
    DB-->>Service: Booking and token through repository
    Service->>Notify: Record history then bounded push
    Service->>Wait: Close matching entry
    Service-->>UI: Open private reservation
  end
end
```

Source trace: `packages/api/src/modules/public-booking/public-booking.router.ts`, `packages/api/src/modules/public-booking/public-booking.service.ts`, `packages/api/src/modules/public-booking/public-booking.repository.ts`.

## Public reservation creation lifecycle

This is the current public creation path, not the deferred deposit design. Existing hold, cancellation and attendance behavior is documented in the agenda guide; link-owned replacement is in the manage-booking guide.

```mermaid
stateDiagram-v2
state "No accepted reservation yet" as Choosing
state "Confirmed reservation" as Confirmed
[*] --> Choosing: Open public booking form
Choosing --> Choosing: Invalid proof, refused slot or conflict
Choosing --> Confirmed: Accepted insertion commits
```

| Transition                                | Source evidence                                                                                                                                 |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Form entry and failed-submit continuation | `apps/nextjs/src/app/[slug]/_components/booking-flow.tsx:74`                                                                                    |
| Validation, conflict and confirmed insert | `packages/api/src/modules/public-booking/public-booking.service.ts:320`; `packages/api/src/modules/public-booking/public-booking.service.ts:93` |

## Key files

| File                                                                   | Role                                                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `apps/nextjs/src/app/[slug]/page.tsx`                                  | Server composition: BarberHeader, GalleryStrip, MyBookings, BookingFlow, PlaceSection, HoursSection, BookingBar. |
| `apps/nextjs/src/app/[slug]/_components/booking-flow.tsx`              | ServicePicker and WeekGrid (week of free times) in a sheet; ClientForm and PhoneCodeForm; refresh on conflict.   |
| `packages/api/src/modules/public-booking/public-booking.service.ts`    | Profile projection, date checks, slot revalidation, initial state and post-commit hooks.                         |
| `packages/api/src/modules/public-booking/public-booking.repository.ts` | Slug/token lookup, composed booking/gallery reads, locked phone cap.                                             |
| `packages/api/src/modules/booking/booking.repository.ts`               | Shared insert transaction and overlap protection.                                                                |

## Business rules and limits

Rule anchors: `packages/api/src/modules/public-booking/public-booking.service.ts:60`, `packages/api/src/modules/public-booking/public-booking.service.ts:320`.

- API horizon: today through 60 days ahead, inclusive, in business local time zone (`Account.timezone`). UI shows 14 days (visible date count (`DAYS_SHOWN`) in public booking form (`BookingFlow`)).
- Default timezone: `America/Argentina/Buenos_Aires`; grid 30 minutes; default barber lead 30 minutes (`packages/db/src/schema/account.ts`, `packages/db/src/schema/catalog.ts`).
- At most 2 future active appointments per phone/barber. Confirmed and live pending holds count. Count and insert share a per-barber/phone lock.
- `initialState()` confirms right away unless the professional opted in to deposits (`deposit_mode = 'transfer'`); then the booking starts `pending_deposit` with a hold. Price, location, the deposit amount and the transfer alias are copied into the booking, so a later profile edit never changes what a pending client must pay or where (`booking.deposit_alias`, migration 0030). A row stored without its own alias (written by the previous version during a deploy) shows the professional's current alias.
- Create: 5 requests/IP/fixed hour; cancel/reschedule share 20/IP/hour (`packages/api/src/modules/rate-limit/rate-limit.service.ts`).
- Open status looks ahead 7 days; it describes working hours, not whether every slot is free.

## Edge cases and failure handling

No active services shows a contact message. Missing/inactive slug is not-found error (`NOT_FOUND`). Inactive/foreign service is not-found error (`NOT_FOUND`). Expired access hides booking and returns no slots. A stale slot or database overlap becomes conflict error (`CONFLICT`) and refreshes the grid while retaining client fields. Exact-slot recovery returns an existing active token only after required phone verification passed; flag-bypassed requests do not recover tokens. History write/push failure does not roll back a booking. The 3500 ms notification timeout covers push, not the preceding history write.

## Security and tenant isolation notes

No business and barber ownership ids comes from the visitor. The slug resolves both; all later reads/inserts use them. Public profile exposes service ids but not tenant/barber ids. Tokens are 32 random bytes encoded base64url (43 characters). Phone proof and reservation token are separate credentials. Database exclusion handles simultaneous overlapping inserts; service checks alone are not a guarantee.

## Tests that cover it

- `packages/api/src/modules/public-booking/__tests__/public-booking.service.test.ts`
- `packages/api/src/modules/public-booking/__tests__/public-booking.repository.integration.test.ts`
- `apps/nextjs/src/app/[slug]/__tests__/booking-flow.test.tsx`
- `apps/nextjs/e2e/public-booking.spec.ts`

Tests are listed as coverage sources, not as a claim they were run for this documentation change.

## Related ADRs/docs

For the complete persisted booking lifecycle, including supported holds and attendance, see [agenda](agenda.md#booking-lifecycle). See [manage booking](manage-booking.md#rescheduling-lifecycle) for replacement through the same private link.

[Map](../map.md), [phone verification](phone-verification.md), [manage booking](manage-booking.md), [schedule](schedule-availability.md), [time/overlap ADR](../adr/0004-time-model-and-double-booking.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
