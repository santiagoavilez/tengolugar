# Waitlist

## What it does

Clients ask to hear about a freed time with a barber, optionally for a day and part of the day. A cancellation can send push immediately. Clients without a working push device appear in the barber's manual WhatsApp list. It does not reserve the slot for them.

## Flow

1. On `/{slug}`, WaitlistJoin collects name, normalized phone, preferredDate/band and optional push device. It reuses public phone-code endpoints/proofs when required, then calls `waitlist.join`.
2. The waitlist service resolves the barber/account, checks access/date/phone proof, then repository.upsertEntry writes waitlist_entry.
3. After a cancellation, or a fully non-overlapping reschedule, booking/public-booking calls onSlotFreed. It loads matching open entries, claims waitlist_notice per entry/start, and sends push with `/{slug}?fecha=...&hora=...`.
4. `/agenda/clientes` mounts WaitlistSummary -> `waitlist.pending`. The repository finds cancelled appointments whose original range has no live overlap, open entries without push, and prior notices. The service pairs matching dates/bands.
5. The barber opens a manual WhatsApp contact and marks `waitlist.markNotified`; the repository records the pair. A successful booking invokes onBooked to close that phone's open entry. Daily cron expires old entries.

```mermaid
flowchart TD
  Client[WaitlistJoin] --> Join[waitlist.join]
  Join --> Entry[(waitlist_entry)]
  Cancel[Booking cancelled / moved away] --> Hook[onSlotFreed]
  Entry --> Hook
  Hook --> Claim[(waitlist_notice)]
  Claim --> Push[Push to matching clients]
  Fail[Definite push failure] --> Manual[waitlist.pending]
  Push --> Fail
  Manual --> Barber[Manual WhatsApp and markNotified]
  Push --> Page[Public page with time preselected]
  Page --> Book[Normal booking flow wins the slot]
  Book --> Closed[onBooked]
```

## Key files

| File                                                                  | Role                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `apps/nextjs/src/app/[slug]/_components/waitlist-join.tsx`            | WaitlistForm, optional browser device and phone proof orchestration.     |
| `apps/nextjs/src/app/agenda/_components/clients/waitlist-summary.tsx` | Barber pending list and mark-notified mutation.                          |
| `packages/api/src/modules/waitlist/waitlist.router.ts`                | Verification/sender wiring, bounded hook adapters and join IP limit.     |
| `packages/api/src/modules/waitlist/waitlist.service.ts`               | Date/band matching, expiry, hooks and manual list.                       |
| `packages/api/src/modules/waitlist/waitlist.repository.ts`            | Entry upsert, deduplication claims, released push and freed-range query. |
| `packages/db/src/schema/waitlist.ts`                                  | Entry states and notice uniqueness.                                      |

## Business rules and limits

Rule anchors: `packages/api/src/modules/waitlist/waitlist.service.ts:63`, `packages/api/src/modules/waitlist/waitlist.repository.ts:189`.

- Morning is before 13:00 account local time; afternoon starts at 13:00. `any` matches either.
- Desired day is today through 60 days ahead. UI shows 14 days. Any-day entries expire after exactly 7 x 24 hours; date-specific entries expire at the next local midnight.
- One open active/notified entry per phone/barber. Rejoining replaces details/device/expiry on that row. Existing notice pairs are not cleared by that upsert.
- Freed times must be strictly more than 2 hours ahead; exactly 2 hours is skipped. Notices match day/band, not a requested service or duration.
- Each entry/start pair is claimed once. Being notified does not close the entry; booking does. First normal booking wins under the booking exclusion constraint.
- Join allows 20 requests/IP/fixed hour. Optional push device needs configured VAPID sender. Hooks wait at most 3500 ms for their work; this timeout does not cancel database/network operations.

## Edge cases and failure handling

Missing/invalid phone proof is FORBIDDEN before writing; PRECONDITION_FAILED means push is unavailable. Unknown slug is NOT_FOUND. Unlike public-booking.findProfile, waitlist.findProfile does not filter professional.isActive: the normal public page is hidden for inactive barbers, but the direct join lookup checks existence/access, not that flag. Expired accounts reject join and produce no notices/pending items.

A definite push failure releases the notice and drops device keys together, making the manual list eligible. An unconfirmed timeout keeps the claim/device because push may arrive. Hook failures are logged and never undo cancellation/booking. Manual markNotified validates an open entry but does not rerun the full slot matcher. The freed-slot query checks active-booking overlap, not current weekly hours/exceptions or service fit; the booking flow remains authoritative when the client opens the notice.

## Security and tenant isolation notes

The public slug resolves ownership; professional queries use context accountId/professionalId. Some internal operations use globally unique entry/professional ids resolved upstream (`releasePush`, `markBooked`), rather than repeating accountId. Cron expiry is intentionally cross-account. With phone verification enabled, proof protects the replace-by-phone behavior from another visitor. Demo visitor phones are masked in pending responses. No client reservation tokens are needed or returned for a waitlist entry.

## Tests that cover it

- `packages/api/src/modules/waitlist/__tests__/waitlist.service.test.ts`
- `packages/api/src/modules/waitlist/__tests__/waitlist.repository.integration.test.ts`
- `packages/api/src/modules/waitlist/__tests__/waitlist.router.test.ts`
- `apps/nextjs/src/app/[slug]/__tests__/waitlist-join.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/waitlist-notices.test.tsx`
- `apps/nextjs/e2e/waitlist.spec.ts`

## Related ADRs/docs

[Map](../map.md), [phone verification](phone-verification.md), [booking](public-booking.md), [notifications](reminders-notifications.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
