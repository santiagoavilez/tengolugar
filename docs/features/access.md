# Access, trial and billing state

## What it does

The barber can see when trial/paid access is ending and contact the owner to continue. Expiry makes the panel read-only and stops new public bookings without deleting existing data. Payment collection itself is outside this application; admin controls the stored access state.

## Flow

1. Onboarding writes account.accessStatus/accessUntil. Verified first-use phones receive a trial; reused claims produce suspended access.
2. Agenda layout mounts AccessBannerContainer -> `account.me` -> shared getAccessState. AccessBanner renders the warning/contact link, except for demo.
3. Every professional procedure resolves the account in `trpc.ts`. assertAccess rejects expired-account mutations, unless the procedure explicitly allows expired access.
4. Public booking/waitlist services check the resolved account with isAccessExpired before new writes/slots. Existing public get/cancel remain usable.
5. `/admin` -> admin procedures -> admin service/repository -> account updates. Future reads immediately derive state from the stored status/date.

```mermaid
flowchart LR
  Onboard[Onboarding] --> Account[(account accessStatus / accessUntil)]
  Admin[Admin actions] --> Account
  Account --> Rule[getAccessState]
  Rule --> Banner[Panel banner]
  Rule --> Gate[Mutation / public booking gates]
  Gate --> Read[Queries and allowed cancellations remain]
```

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

- Stored status: trial, active or suspended. Derived state: ok, expiring, grace or expired.
- More than 5 x 24 hours left: ok. From 5 days down to exactly expiry: expiring. After expiry through exactly 3 x 24 hours late: grace. Past 3 days: expired. Suspended is immediately expired regardless of date.
- daysLeft uses ceiling of milliseconds/86400000, not local calendar-day counting. Default trial/extension period is 30 days.
- Queries remain available. Explicit expired-access mutations are booking.cancel, notification.markRead/markAllRead and push.unsubscribe.
- Public profile returns available false, slots/rescheduleSlots empty; create/reschedule/requestCode and waitlist.join refuse. get/cancel/verifyCode still work.
- Reminder passes skip expired accounts; waitlist freed-slot pushes and pending list do too. Grace is still full working access.
- Banner dates use America/Argentina/Buenos_Aires and contact NEXT_PUBLIC_ACCESS_WHATSAPP, falling back to SITE.whatsapp.

## Edge cases and failure handling

The typed refusal is FORBIDDEN with error.data.reason = ACCESS_EXPIRED. UI hiding alone is not enforcement. account.onboard/signPhotoUpload use protected rather than professional context, so the expiry gate does not see them; an expired user can mint an avatar signature but cannot attach it through updatePhoto. Reactivate changes status, not date: an already old date can remain expired. setUntil changes date, not suspended status. No automated charge, invoice, payment webhook or self-service access extension is implemented by these modules.

## Security and tenant isolation notes

Access is attached to Account, not client-supplied membership claims. Settings schemas omit accessStatus/accessUntil as well as ownership fields. Only admin mutations change paid access. The current resolver supports the individual account path; orgProcedure exists but no module router uses it. Do not read the shop schema as an implemented shop billing/user interface.

## Tests that cover it

- `packages/api/src/modules/admin/__tests__/admin.service.test.ts`
- `packages/api/src/modules/admin/__tests__/admin.repository.integration.test.ts`
- `packages/api/src/modules/account/__tests__/signup-phone.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/access-banner.test.tsx`

## Related ADRs/docs

[Map](../map.md), [admin](admin.md), [onboarding](onboarding.md), [account ADR](../adr/0003-accounts-individual-and-shop.md), [API guidance](../../packages/api/CLAUDE.md).
