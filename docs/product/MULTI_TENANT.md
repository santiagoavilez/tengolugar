# Keep Account as tenant; validate the smallest useful team workflow

The snapshot serves individual professionals. A shop schema and Clerk organization role primitives exist, but do not imply a shop product. Follow [ADR 0003](../adr/0003-accounts-individual-and-shop.md) for the Account model and [ADR 0007](../adr/0007-target-multi-staff-businesses.md) for product focus and shop/public-link ownership.

## Where the current boundary is

- [Account schema](../../packages/db/src/schema/account.ts) distinguishes `individual` and `shop` with internal account IDs and Clerk user/org references. [tRPC](../../packages/api/src/trpc.ts) uses the individual resolver for professional requests; repository scope then includes account and professional. Organization capability checks exist but no feature router was found using the builder.
- [Shops RBAC](../../odd/tasks/shops-rbac.md) is the detailed plan and decision record, not a second current backlog. Shop creation, invitations/member resolution, owner features and nested public shop pages are not evidenced by the inspected routes. An any-professional slot calculation exists in [availability](../../packages/api/src/modules/availability/README.md); it does not by itself implement service-first booking or resource scheduling.
- Individual flow stays usable without a Clerk organization. Clerk remains the identity provider. Internal Account/Professional rows, not browser-supplied IDs, define application data scope.

## Permission and membership acceptance

| Boundary | First behavior to prove |
| --- | --- |
| Owner vs. professional | Owner manages staff, business settings, service configuration and eligible shop-wide agenda/reporting; professionals get only allowed own-agenda and record actions. Owner may also take bookings. |
| Rotation and removal | Verify membership and capability on the server for the selected authorized shop; reassign or cancel future appointments before leaving per ADR 0007. Shop data/history never follows the departing professional. Preserve reservation links; follow the accepted slug ownership and redirect rules. |
| Tenant isolation | For each private operation, validate IDs against server-derived context. Two-tenant checks cover alternate IDs, stale organization sessions, removed membership, own vs. other agendas, account-wide reports, exports, bulk actions, jobs, public views and private file URLs. UI hiding is not authorization. |
| Membership authority | Recommend Clerk as the organization membership/role authority and DB as the record of business scope and history. Approve who owns revocation and active status before implementation. If mirroring becomes necessary, design replay, out-of-order events and reconciliation before adding a second writer. |

Review provider role limits and pricing only when making a commercial or technical decision. Reception, a separate administrator persona, cross-business staff, multi-location, shared catalog/cabins/equipment and per-professional billing are discovery questions, not prerequisites or default schema changes. Do not take a mirrored Clerk identity field as permission or assume database row policies protect a privileged connection.

## First discovery step

Use the [center interview guide](../research/aesthetic-center-interview.md) to validate service-first vs. professional-first (D9), staffing, rooms, assignment, deposits, rebooking and who sees cash, revenue, appointments, customers, settings and billing. Then choose one scoped, backward-compatible workflow with its negative tests; do not migrate historical data or replace the current providers. Keep policy decisions and implementation scoping distinct from [TEN-001/TEN-002](../audit/BACKLOG.md).
