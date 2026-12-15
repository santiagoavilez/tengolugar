# Access, trial and billing state

## In plain words

The barber sees a warning when trial or paid access is close to ending. A short grace period keeps the business working after the date passes; suspension stops access immediately. When access expires, records remain readable and existing reservations can still be cancelled, but new work is restricted. The barber contacts the product owner to arrange payment outside the app, and an administrator changes the stored access.

## What it does

The barber can see when trial/paid access is ending and contact the owner to continue. A new account gets a 14-day trial with Pro limits; when a trial or paid access lapses, the account falls to the Free plan and keeps working (bookings, panel, public page) with the Free limits (`odd/tasks/plans.md`). Only a suspended account is read-only and stops new public bookings, without deleting existing data. Payment collection itself is outside this application; admin controls the stored access state.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open agenda or booking page"] --> B{"Working, warning, grace or expired?"}
B -->|Working| C["Use product normally"]
B -->|Warning or grace| D["See expiry banner and contact owner"]
D --> C
B -->|Expired or suspended| E["Read records; new bookings and most edits refused"]
E --> F["Arrange access with owner outside app"]
F --> G["Administrator updates access"]
G --> A
```

### Implementation trace

1. Account setup stores a trial or suspended status and an access end date. Whether the verified phone has already claimed a trial is decided inside the creation transaction.

2. The agenda banner reads the account query, `account.me`, and uses the shared access calculation, `getAccessState`, except that demo banners are suppressed.

3. Protected barber mutations resolve the signed-in business before their access guard runs. Public booking and waitlist services check the business they resolved from the public link; existing reservation reads and cancellation remain available.

4. An explicitly authorized administrator changes status or date through the admin API. The next read recalculates working access immediately; no billing webhook or expiry scheduler changes it.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Agenda banner or public page
  participant Router as Account or professional router
  participant Service as Account or public booking service
  participant Repository as Account repository
  participant DB as Postgres
  participant Admin as Admin API

UI->>Router: Read account or request an action
Router->>Repository: Resolve signed-in account for professional request
Repository->>DB: Read status and end date
DB-->>Router: Account context
alt Expired restricted mutation
  Router-->>UI: Access-expired refusal
else Read or allowed operation
  Router->>Service: Run with resolved context
  Service->>Repository: Read or apply permitted change
  Repository->>DB: Scoped query
  DB-->>UI: Result through layers
end
Note over Service,DB: Public booking checks access in service after slug lookup
Note over UI,Admin: Payment arrangement is outside application
Admin->>DB: Authorized access update through admin service and repository
UI->>Router: Reload account
Router-->>UI: Derive fresh banner and gates
```

Source trace: `packages/api/src/modules/account/account.service.ts`, `packages/api/src/modules/account/account.repository.ts`, `packages/api/src/modules/admin/admin.service.ts`.

## Stored trial and access status

Status changes are explicit writes. Expiration alone does not change trial into active or suspended: working access is derived separately from status and date. The date-only admin action preserves status. Extending sets active and adds thirty days from the later of now and the existing end date.

```mermaid
stateDiagram-v2
state "Trial" as Trial
state "Active paid access" as Active
state "Suspended" as Suspended
[*] --> Trial: New unused trial or verification bypass
[*] --> Suspended: Required proven trial phone already claimed
Trial --> Active: Admin extends or reactivates
Trial --> Suspended: Admin suspends
Active --> Suspended: Admin suspends
Suspended --> Active: Admin extends or reactivates
Trial --> Trial: Admin changes only date
Active --> Active: Admin extends or changes only date
Suspended --> Suspended: Admin changes only date
```

| Transition                        | Source evidence                                                                                            |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Creation as trial or suspended    | `packages/api/src/modules/account/account.repository.ts:92`                                                |
| Extend to active                  | `packages/api/src/modules/admin/admin.repository.ts:53`                                                    |
| Suspend or reactivate             | `packages/api/src/modules/admin/admin.service.ts:85`; `packages/api/src/modules/admin/admin.service.ts:88` |
| Date-only changes preserve status | `packages/api/src/modules/admin/admin.service.ts:90`                                                       |

## Derived working-access lifecycle

These states are calculated on each read, not stored by a scheduled job. The natural clock path below assumes a non-suspended status and unchanged end date. Admin date changes can jump to any corresponding state on the next read; reactivation alone does not repair an old date.

```mermaid
stateDiagram-v2
state "Working with more than five days left" as Ok
state "Expiring within five days" as Expiring
state "Working grace up to three days late" as Grace
state "Expired or suspended" as Expired
Ok --> Expiring: Clock reaches five days remaining
Expiring --> Grace: Clock passes end date
Grace --> Expired: Clock passes three days late
Ok --> Expired: Admin suspends
Expiring --> Expired: Admin suspends
Grace --> Expired: Admin suspends
Expired --> Ok: Admin extension gives active future access
```

| Transition                       | Source evidence                                                                               |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| Clock path and exact boundaries  | `packages/db/src/access-rules.ts:32`                                                          |
| Suspension overrides date        | `packages/db/src/access-rules.ts:30`                                                          |
| Extension returns working access | `packages/api/src/modules/admin/admin.repository.ts:54`; `packages/db/src/access-rules.ts:32` |

## Key files

| File                                                                        | Role                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `packages/db/src/access-rules.ts`                                           | Shared pure state/expiry thresholds.                            |
| `packages/api/src/auth/access.ts`                                           | FORBIDDEN errors and ACCESS_EXPIRED cause.                      |
| `packages/api/src/trpc.ts`                                                  | Professional mutation enforcement and any-access escape points. |
| `packages/db/src/schema/account.ts`                                         | Access status/date and defaults.                                |
| `packages/db/src/schemas.ts`                                                | Excludes access fields from barber settings updates.            |
| `apps/nextjs/src/app/agenda/_components/access/access-banner-container.tsx` | Reads account, suppresses demo banner.                          |
| `apps/nextjs/src/app/agenda/_components/access/access-banner.tsx`           | State wording and WhatsApp contact.                             |
| `packages/api/src/modules/admin/admin.repository.ts`                        | Privileged updates and atomic extension.                        |

## Business rules and limits

Rule anchors: `packages/db/src/access-rules.ts:24`.

- Stored status: trial, active or suspended, plus the paid plan (`basico` | `pro`, migration `0040`, default `pro`). Derived state: ok, expiring, grace, free or expired.
- More than 5 x 24 hours left: ok. From 5 days down to exactly expiry: expiring. A trial is `free` right after expiry (no grace). Paid access: through exactly 10 x 24 hours late, grace; past that, free. Suspended is immediately expired regardless of date.
- `planOf` gives the limits that apply: a running trial is Pro, paid access (grace included) its stored plan, `free` and suspended accounts Free. `PLAN_LIMITS` in `@acme/db/access-rules` is the one table of limits.
- The calculated days remaining (`daysLeft`) uses ceiling of milliseconds/86400000, not local calendar-day counting. The trial is 14 days (`TRIAL_DAYS`); the admin extension stays 30 days. A number that already had its trial starts on Free (a trial ending at signup) instead of suspended.
- Only `expired` (suspended) blocks. Queries remain available. Explicit suspended-access mutations are booking.cancel, notification.markRead/markAllRead and push.unsubscribe.
- Public profile returns available false, slots/rescheduleSlots empty; create/reschedule/requestCode and waitlist.join refuse. get/cancel/verifyCode still work.
- Reminder passes skip suspended accounts; waitlist freed-slot pushes and pending list do too. Grace is still full working access.
- Banner dates use America/Argentina/Buenos_Aires and contact NEXT_PUBLIC_ACCESS_WHATSAPP, falling back to SITE.whatsapp.

## Edge cases and failure handling

The typed refusal is permission error (`FORBIDDEN`) with error.data.reason = expired-access reason (`ACCESS_EXPIRED`). UI hiding alone is not enforcement. Account setup and avatar signing (`account.onboard` and `account.signPhotoUpload`) use protected rather than professional context, so the expiry gate does not see them; an expired user can mint an avatar signature but cannot attach it through avatar attachment action (`updatePhoto`). Reactivate changes status, not date: an already old date can remain expired. Date-only admin action (`setUntil`) changes date, not suspended status. No automated charge, invoice, payment webhook or self-service access extension is implemented by these modules.

## Security and tenant isolation notes

Access is attached to Account, not client-supplied membership claims. Settings schemas omit access status and end date as well as ownership fields. Only admin mutations change paid access. The current resolver supports the individual account path; shop-capability procedure builder (`orgProcedure`) exists but no module router uses it. Do not read the shop schema as an implemented shop billing/user interface.

## Tests that cover it

- `packages/api/src/modules/admin/__tests__/admin.service.test.ts`
- `packages/api/src/modules/admin/__tests__/admin.repository.integration.test.ts`
- `packages/api/src/modules/account/__tests__/signup-phone.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/access-banner.test.tsx`

## Related ADRs/docs

[Map](../map.md), [admin](admin.md), [onboarding](onboarding.md), [account ADR](../adr/0003-accounts-individual-and-shop.md), [API guidance](../../packages/api/CLAUDE.md).
