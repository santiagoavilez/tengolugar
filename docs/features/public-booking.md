# Public booking page and flow

## What it does

A visitor opens a barber's link without creating an account. They see services, photos, hours and location, then select a service and a free time. A successful booking opens a private management link.

## Flow

1. `apps/nextjs/src/app/[slug]/page.tsx` calls `publicBooking.profile`. The service resolves the active barber by slug and the repository reads professional/account, active services, weekly hours, exceptions and gallery photos.
2. `BookingFlow` calls `publicBooking.slots` for the selected service/day. `freeSlots` reads schedule and bookings, then calls the pure availability engine.
3. After name/normalized WhatsApp and any required phone proof, `publicBooking.create` rechecks availability. `insertWithPhoneLimit` delegates to booking's transaction to clean expired holds and insert the booking.
4. After commit, the service records a barber notification, sends push, and closes a matching waitlist entry. The browser navigates to `/reserva/{accessToken}?nuevo=1`.

```mermaid
flowchart LR
  Page[Slug page] --> Profile[publicBooking.profile]
  Flow[BookingFlow] --> Slots[publicBooking.slots]
  Slots --> Engine[Availability engine]
  Flow --> Proof[Phone proof if required]
  Proof --> Create[publicBooking.create]
  Create --> Tx[Booking repository transaction]
  Tx --> DB[(booking)]
  DB --> Notice[History and push / waitlist]
  Notice --> Link[Reservation link]
```

## Key files

| File                                                                   | Role                                                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `apps/nextjs/src/app/[slug]/page.tsx`                                  | Server composition: BarberHeader, GalleryStrip, MyBookings, BookingFlow, PlaceSection, HoursSection, BookingBar. |
| `apps/nextjs/src/app/[slug]/_components/booking-flow.tsx`              | ServicePicker, DayPicker and SlotGrid in a sheet; ClientForm and PhoneCodeForm; refresh on conflict.             |
| `packages/api/src/modules/public-booking/public-booking.service.ts`    | Profile projection, date checks, slot revalidation, initial state and post-commit hooks.                         |
| `packages/api/src/modules/public-booking/public-booking.repository.ts` | Slug/token lookup, composed booking/gallery reads, locked phone cap.                                             |
| `packages/api/src/modules/booking/booking.repository.ts`               | Shared insert transaction and overlap protection.                                                                |

## Business rules and limits

Rule anchors: `packages/api/src/modules/public-booking/public-booking.service.ts:60`, `packages/api/src/modules/public-booking/public-booking.service.ts:320`.

- API horizon: today through 60 days ahead, inclusive, in Account.timezone. UI shows 14 days (`DAYS_SHOWN` in BookingFlow).
- Default timezone: `America/Argentina/Buenos_Aires`; grid 30 minutes; default barber lead 30 minutes (`packages/db/src/schema/account.ts`, `packages/db/src/schema/catalog.ts`).
- At most 2 future active appointments per phone/barber. Confirmed and live pending holds count. Count and insert share a per-barber/phone lock.
- `initialState()` currently always confirms; deposit fields exist but this flow does not collect a deposit. Price and location are copied into the booking.
- Create: 5 requests/IP/fixed hour; cancel/reschedule share 20/IP/hour (`packages/api/src/modules/rate-limit/rate-limit.service.ts`).
- Open status looks ahead 7 days; it describes working hours, not whether every slot is free.

## Edge cases and failure handling

No active services shows a contact message. Missing/inactive slug is NOT_FOUND. Inactive/foreign service is NOT_FOUND. Expired access hides booking and returns no slots. A stale slot or database overlap becomes CONFLICT and refreshes the grid while retaining client fields. Exact-slot recovery returns an existing active token only after required phone verification passed; flag-bypassed requests do not recover tokens. History write/push failure does not roll back a booking. The 3500 ms notification timeout covers push, not the preceding history write.

## Security and tenant isolation notes

No accountId/professionalId comes from the visitor. The slug resolves both; all later reads/inserts use them. Public profile exposes service ids but not tenant/barber ids. Tokens are 32 random bytes encoded base64url (43 characters). Phone proof and reservation token are separate credentials. Database exclusion handles simultaneous overlapping inserts; service checks alone are not a guarantee.

## Tests that cover it

- `packages/api/src/modules/public-booking/__tests__/public-booking.service.test.ts`
- `packages/api/src/modules/public-booking/__tests__/public-booking.repository.integration.test.ts`
- `apps/nextjs/src/app/[slug]/__tests__/booking-flow.test.tsx`
- `apps/nextjs/e2e/public-booking.spec.ts`

Tests are listed as coverage sources, not as a claim they were run for this documentation change.

## Related ADRs/docs

[Map](../map.md), [phone verification](phone-verification.md), [manage booking](manage-booking.md), [schedule](schedule-availability.md), [time/overlap ADR](../adr/0004-time-model-and-double-booking.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
