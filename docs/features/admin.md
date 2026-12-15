# Admin back office

## In plain words

The product administrator sees the businesses, their access dates and recent booking activity. They can add access time after an offline payment, suspend a business or adjust a date. Signing in alone is not enough: the administrator must be explicitly allowed. If identity-provider enrichment fails, the business rows still load without those extra contact details.

## What it does

The product owner lists accounts, contact/activity details and access expiry. They extend access after an offline payment, suspend/reactivate an account or set an expiry date. There is no payment processor or invoice flow here.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open admin address"] --> B{"Signed in and explicitly allowed?"}
B -->|No| C["Sign in or see not found"]
B -->|Yes| D["Review accounts and access dates"]
D --> E["Choose extension, suspension, reactivation or date"]
E --> F{"Save succeeds?"}
F -->|No| G["Show error without pretending saved"]
G --> D
F -->|Yes| H["Refresh row and derived access"]
H --> D
```

### Implementation trace

1. The back-office layout and admin API separately check the signed-in user's allow-list membership. The product administrator is not the same as an organization owner role.

2. The account-list query, `admin.accounts`, reads business rows and aggregates recent booking activity, then adds optional email and sign-in details from Clerk. Identity-directory failure leaves database rows usable without enrichment.

3. The access actions extend, suspend, reactivate or set an end date. The admin service applies those changes through its repository, and successful actions refresh the table.

4. The table's row type, `AdminAccount`, is a data shape rather than an additional rendered screen.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Accounts table
  participant Router as Admin router
  participant Service as Admin service
  participant Repository as Admin repository
  participant DB as Postgres
  participant Clerk as Clerk user directory

UI->>Router: List accounts
alt Signed out or not allow-listed
  Router-->>UI: Deny access
else Authorized
  Router->>Service: List accounts
  Service->>Repository: Read accounts and recent activity
  Repository->>DB: Cross-account admin query
  DB-->>Service: Rows through repository
  Service->>Clerk: Fetch email and recent activity
  alt Clerk fails
    Service-->>UI: Rows with missing enrichment
  else Enrichment succeeds
    Service-->>UI: Enriched rows
  end
end
UI->>Router: Change one account access
Router->>Service: Authorized target and action
Service->>Repository: Atomic extension or status or date update
Repository->>DB: Update account
alt Account missing
  Service-->>UI: Not found
else Updated
  Service-->>UI: Invalidate and refresh list
end
```

Source trace: `packages/api/src/modules/admin/admin.router.ts`, `packages/api/src/modules/admin/admin.service.ts`, `packages/api/src/modules/admin/admin.repository.ts`.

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
- Activity counts appointments created in the last 7 x 24 hours, not appointments occurring in that window. Link count means creator identity (`createdBy`) is null. Counts include appointment statuses without a cancellation filter.
- Account rows are newest first. Slug and WhatsApp are independently selected with SQL min; for a future multi-professional account they need not represent the same professional.
- Clerk enrichment is one Clerk user-list operation (`getUserList`) page with limit 500. There is no pagination beyond that shortcut.
- Extend adds 30 days to greatest(database now, existing stored access end date (`accessUntil`)) and sets active in one UPDATE. Concurrent extensions both count.
- Suspend changes status only. Reactivate sets active with unchanged expiry. Date-only admin action (`setUntil`) changes expiry only.
- Plan: the "Plan" column shows the plan in use ("En uso: Free/Básico/Pro": a running trial is Pro, lapsed access is Free) and a "Plan pago" select (Básico or Pro, `admin.setPlan`) for what the account pays. Free is never set by hand. New accounts and the ones migrated by `0040` default to Pro (`odd/tasks/plans.md`).
- Date display/input uses America/Argentina/Buenos_Aires. A selected date saves as 23:59:59 at UTC-03:00. UI disables all action controls while a mutation is pending.

## Edge cases and failure handling

Unknown target account is not-found error (`NOT_FOUND`). Clerk failure logs but still returns database rows with null enrichment fields. List failure shows an error; mutation failure shows the shared Spanish error toast. Date form remounts when stored access end date (`accessUntil`) changes so a refreshed row cannot silently resubmit its old uncontrolled input. A reactivated account with an old expiry can still be read-only; setting a date alone does not unsuspend it.

## Security and tenant isolation notes

Admin is an intentional cross-account exception. Both layout and API gate access. The browser may supply a target business ownership id (`accountId`) only after that gate; normal professional procedures do not gain this power. ADMIN_USER_IDS and Clerk secret stay server-side. Empty/unlisted admin configuration denies access, not a fallback owner.

## Tests that cover it

- `packages/api/src/modules/admin/__tests__/admin.router.test.ts`
- `packages/api/src/modules/admin/__tests__/admin.service.test.ts`
- `packages/api/src/modules/admin/__tests__/admin.repository.integration.test.ts`
- `apps/nextjs/src/app/admin/__tests__/accounts-table.test.tsx`

## Related ADRs/docs

The full stored-status and clock-derived access lifecycles are in [access and trial](access.md#stored-trial-and-access-status); admin actions do not define a separate lifecycle.

[Map](../map.md), [access state](access.md), [onboarding](onboarding.md), [account ADR](../adr/0003-accounts-individual-and-shop.md).
