# Waitlist

## In plain words

A client can ask to hear about freed time, optionally choosing a day and morning or afternoon. They prove their phone number when required and may allow device notifications. A cancellation can send a matching offer; clients without a usable device appear in the barber's manual contact list. The offer does not reserve the time, and the entry closes when that phone books or the request expires.

## What it does

Clients ask to hear about a freed time with a barber, optionally for a day and part of the day. A cancellation can send push immediately. Clients without a working push device appear in the barber's manual WhatsApp list. It does not reserve the slot for them.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Join waitlist"] --> B["Enter contact and optional day or band"]
B --> C["Verify phone if required; optionally enable push"]
C --> D{"Join accepted?"}
D -->|No| B
D -->|Yes| E["Wait for matching freed time"]
E --> F{"How is offer sent?"}
F -->|Usable push| G["Open device notice"]
F -->|No usable push| H["Barber contacts client manually"]
G --> I["Open public page with proposed time"]
H --> I
I --> J{"Time still free and suitable?"}
J -->|No| E
J -->|Yes| K["Book normally; waiting entry closes"]
E --> L["Request expires without booking"]
```

### Implementation trace

1. The public waiting form collects a name, normalized phone, optional desired day and time band, and optional device. It reuses public phone verification when required before the join action, `waitlist.join`.

2. The service resolves the barber and account, validates access, dates and phone proof, then inserts or replaces the open entry. It does not reserve any slot.

3. After cancellation or a fully non-overlapping move, the freed-slot hook loads matching entries, claims a unique entry/start notice and sends a device offer with the day and time preselected in the public link.

4. The barber's pending query, `waitlist.pending`, pairs still-free cancelled appointment ranges with open entries lacking push. The manual-contact action, `waitlist.markNotified`, records the contact pair.

5. Successful booking closes the matching phone's open entry. The daily job marks overdue entries expired; failed hooks are logged without rolling back the booking or cancellation.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Waitlist form or barber list
  participant Router as Waitlist router
  participant Service as Waitlist service
  participant Repository as Waitlist repository
  participant DB as Postgres
  participant Verify as Phone verification port
  participant Push as Web Push
  participant Hook as Booking freed-slot hook

UI->>Router: Join with preferences and optional device
Router->>Service: Validated slug and contact
Service->>Repository: Resolve account and barber
Repository->>DB: Read profile and access
Service->>Verify: Check proof if required
alt Invalid proof, expired access or invalid date
  Service-->>UI: Refuse before write
else Eligible
  Service->>Repository: Upsert open entry by phone and barber
  Repository->>DB: Preferences and expiry
  Service-->>UI: Joined without holding time
end
Hook->>Service: Slot freed by cancellation or non-overlapping move
Service->>Repository: Match entries and claim entry-start pair
Repository->>DB: Deduplicate notice and mark notified
opt Matching entry has device
  Service->>Push: Public link with proposed time
  alt Definite failure
    Service->>Repository: Release notice and drop device
    Repository->>DB: Atomic cleanup for manual fallback
  else Unconfirmed or successful
    Note over Service,DB: Keep notice claim
  end
end
UI->>Router: Barber reads pending or marks manual contact
Router->>Service: Scoped professional action
Service->>Repository: Find matches or record notice
Repository->>DB: Scoped reads and writes
Note over Service,DB: Booking closes open entry, daily cron expires overdue entries
```

Source trace: `packages/api/src/modules/waitlist/waitlist.router.ts`, `packages/api/src/modules/waitlist/waitlist.service.ts`, `packages/api/src/modules/waitlist/waitlist.repository.ts`.

## Waitlist entry lifecycle

Notified is still open: another matching time may be offered later. Rejoining an open entry resets its status and preferences but does not erase prior notice pairs. After booked or expired, joining creates a new row rather than reopening that closed row. A failed push removes its notice and device, not the notified status.

```mermaid
stateDiagram-v2
state "Active waiting entry" as Active
state "Notified but still waiting" as Notified
state "Booked" as Booked
state "Expired" as Expired
[*] --> Active: Accepted join
Active --> Active: Rejoin replaces preferences
Notified --> Active: Rejoin replaces preferences
Active --> Notified: Claim an offer
Notified --> Notified: Claim another offer or release failed push
Active --> Booked: Matching phone books
Notified --> Booked: Matching phone books
Active --> Expired: Daily expiry after deadline
Notified --> Expired: Daily expiry after deadline
```

| Transition                                               | Source evidence                                                |
| -------------------------------------------------------- | -------------------------------------------------------------- |
| Join and rejoin to active                                | `packages/api/src/modules/waitlist/waitlist.repository.ts:82`  |
| Open to notified; later offers keep notified             | `packages/api/src/modules/waitlist/waitlist.repository.ts:138` |
| Failed push keeps status while dropping claim and device | `packages/api/src/modules/waitlist/waitlist.repository.ts:168` |
| Active or notified to booked                             | `packages/api/src/modules/waitlist/waitlist.repository.ts:291` |
| Active or notified to expired                            | `packages/api/src/modules/waitlist/waitlist.repository.ts:305` |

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

Missing/invalid phone proof is permission error (`FORBIDDEN`) before writing; unmet-prerequisite error (`PRECONDITION_FAILED`) means push is unavailable. Unknown slug is not-found error (`NOT_FOUND`). Unlike public-booking.findProfile, waitlist.findProfile does not filter public barber active flag (`professional.isActive`): the normal public page is hidden for inactive barbers, but the direct join lookup checks existence/access, not that flag. Expired accounts reject join and produce no notices/pending items.

A definite push failure releases the notice and drops device keys together, making the manual list eligible. An unconfirmed timeout keeps the claim/device because push may arrive. Hook failures are logged and never undo cancellation/booking. Manual manual-contact action (`markNotified`) validates an open entry but does not rerun the full slot matcher. The freed-slot query checks active-booking overlap, not current weekly hours/exceptions or service fit; the booking flow remains authoritative when the client opens the notice.

## Security and tenant isolation notes

The public slug resolves ownership; professional queries use context business and barber ownership ids. Some internal operations use globally unique entry/professional ids resolved upstream (failed-offer cleanup (`releasePush`), waitlist closure write (`markBooked`)), rather than repeating business ownership id (`accountId`). Cron expiry is intentionally cross-account. With phone verification enabled, proof protects the replace-by-phone behavior from another visitor. Demo visitor phones are masked in pending responses. No client reservation tokens are needed or returned for a waitlist entry.

## Tests that cover it

- `packages/api/src/modules/waitlist/__tests__/waitlist.service.test.ts`
- `packages/api/src/modules/waitlist/__tests__/waitlist.repository.integration.test.ts`
- `packages/api/src/modules/waitlist/__tests__/waitlist.router.test.ts`
- `apps/nextjs/src/app/[slug]/__tests__/waitlist-join.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/waitlist-notices.test.tsx`
- `apps/nextjs/e2e/waitlist.spec.ts`

## Related ADRs/docs

[Map](../map.md), [phone verification](phone-verification.md), [booking](public-booking.md), [notifications](reminders-notifications.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
