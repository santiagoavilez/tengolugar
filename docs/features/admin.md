# Admin back office

## What it does

The product owner lists accounts, contact/activity details and access expiry. They extend access after an offline payment, suspend/reactivate an account or set an expiry date. There is no payment processor or invoice flow here.

## Flow

1. `/admin` layout reads Clerk auth and calls isAdminUser; non-admin access is hidden as not found.
2. AdminContainer -> `admin.accounts` -> admin service.list -> repository.listAccounts reads all account rows and aggregated professional/booking data.
3. The service fetches Clerk user details through ClerkUsersPort and adds getAccessState, email and lastActiveAt. AccountsTable displays rows; AdminAccount is a TypeScript row type, not another component.
4. Table callbacks call `admin.extend`, suspend, reactivate or setUntil. The admin service updates account through its repository, then the container invalidates the admin query prefix.

```mermaid
flowchart LR
  Layout[Admin layout and API adminProcedure] --> Screen[AdminContainer]
  Screen --> List[admin.accounts]
  List --> Repo[Admin repository]
  Repo --> DB[(account / professional / booking)]
  List --> Clerk[ClerkUsersPort]
  Screen --> Write[extend / suspend / reactivate / setUntil]
  Write --> Access[(account access)]
```

## Key files

| File                                                        | Role                                                                  |
| ----------------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/nextjs/src/app/admin/layout.tsx`                      | Route-level admin denial and noindex metadata.                        |
| `apps/nextjs/src/app/admin/_components/admin-container.tsx` | Data, shared mutation handling and invalidation.                      |
| `apps/nextjs/src/app/admin/_components/accounts-table.tsx`  | Presentational table, date input and callbacks.                       |
| `packages/api/src/lib/admin.ts`                             | Comma-separated ADMIN_USER_IDS allow-list.                            |
| `packages/api/src/trpc.ts`                                  | Independent API adminProcedure gate.                                  |
| `packages/api/src/modules/admin/admin.router.ts`            | Clerk client wiring and input schemas.                                |
| `packages/api/src/modules/admin/admin.service.ts`           | Activity window, optional enrichment, actions and not-found handling. |
| `packages/api/src/modules/admin/admin.repository.ts`        | Cross-account listing and atomic expiry extension.                    |

## Business rules and limits

Rule anchors: `packages/api/src/modules/admin/admin.repository.ts:49`, `packages/api/src/modules/admin/admin.repository.ts:12`.

- Only Clerk user ids explicitly listed in ADMIN_USER_IDS qualify. This is not org:admin shop role authorization.
- Activity counts appointments created in the last 7 x 24 hours, not appointments occurring in that window. Link count means createdBy is null. Counts include appointment statuses without a cancellation filter.
- Account rows are newest first. Slug and WhatsApp are independently selected with SQL min; for a future multi-professional account they need not represent the same professional.
- Clerk enrichment is one getUserList page with limit 500. There is no pagination beyond that shortcut.
- Extend adds 30 days to greatest(database now, existing accessUntil) and sets active in one UPDATE. Concurrent extensions both count.
- Suspend changes status only. Reactivate sets active with unchanged expiry. setUntil changes expiry only.
- Date display/input uses America/Argentina/Buenos_Aires. A selected date saves as 23:59:59 at UTC-03:00. UI disables all action controls while a mutation is pending.

## Edge cases and failure handling

Unknown target account is NOT_FOUND. Clerk failure logs but still returns database rows with null enrichment fields. List failure shows an error; mutation failure shows the shared Spanish error toast. Date form remounts when accessUntil changes so a refreshed row cannot silently resubmit its old uncontrolled input. A reactivated account with an old expiry can still be read-only; setting a date alone does not unsuspend it.

## Security and tenant isolation notes

Admin is an intentional cross-account exception. Both layout and API gate access. The browser may supply a target accountId only after that gate; normal professional procedures do not gain this power. ADMIN_USER_IDS and Clerk secret stay server-side. Empty/unlisted admin configuration denies access, not a fallback owner.

## Tests that cover it

- `packages/api/src/modules/admin/__tests__/admin.router.test.ts`
- `packages/api/src/modules/admin/__tests__/admin.service.test.ts`
- `packages/api/src/modules/admin/__tests__/admin.repository.integration.test.ts`
- `apps/nextjs/src/app/admin/__tests__/accounts-table.test.tsx`

## Related ADRs/docs

[Map](../map.md), [access state](access.md), [onboarding](onboarding.md), [account ADR](../adr/0003-accounts-individual-and-shop.md).
