# Shops and roles (RBAC)

Objective: a `shop` account (any trade: nails, hair, beauty, massage, barbershops) where several people of one Clerk organization use the same panel, with owner (`org:admin`) and professional (`org:member`) roles enforced on the server. Shops are the primary customer (ADR 0007).
Branch: `feat/shops-rbac` (not created yet). Delivery: `ask-on-risk`. Test runner: Vitest (+ `pnpm test:integration`, Playwright e2e).
Status: PLAN ONLY. Nothing below is implemented; open decisions (D#) block the tasks that cite them. "Barber" in older code means any professional.

## What exists today

- Data model (ADR 0003): `Account.kind` = `individual | shop`, `Account.clerkOrgId` (unique, CHECK `account_shop_has_org`), `Professional.clerkUserId` with `unique(account_id, clerk_user_id)`, composite FK `(account_id, professional_id)` on every barber-owned table. Services, schedules, exceptions, bookings, client notes, gallery, notifications and push are all per professional.
- Policy: `packages/api/src/auth/capabilities.ts` (`ORG_CAPABILITIES`, `hasCapability`) with `view_all_agendas`, `manage_staff`, `manage_services` (admin) and `manage_own_agenda`, `approve_own_deposits` (member). Unit-tested, used by nothing.
- Gate: `orgProcedure(capability)` in `packages/api/src/trpc.ts` checks `ctx.auth.orgId` + `ctx.auth.orgRole`. Used by nothing.
- Seam: `createProfessionalProcedure(resolve)` already takes an injectable resolver; today only `resolveIndividual` (Account `individual` + `ownerClerkUserId`) exists. Every panel procedure (account, booking, clients, gallery, notification, push, schedule, service, waitlist) goes through it and gets `ctx.accountId` + `ctx.professionalId`.
- Clerk: organizations are "Membership optional" so individuals never need an org (see memory `reference_clerk_membership_optional`). No org UI, no invitations, no webhooks.
- ADR 0006 deferred shops; ADR 0007 (2026-11-24) reopens them as the primary target.

## What is missing

1. A way to create a shop (Clerk org + `Account kind=shop`).
2. A shop resolver: `orgId` -> shop account, `userId` -> that member's professional, plus the role in `ctx`.
3. Inviting barbers and turning an accepted invitation into a `Professional` (slug, name, photo, WhatsApp).
4. Role gating of the existing procedures, and an owner way to act on ANOTHER barber (`professionalId` from input, validated against `ctx.accountId`).
5. Owner views: barber selector on the agenda, shop totals.
6. Removing/deactivating a barber; per-barber billing count in `/admin`.
7. UI: hide forbidden actions with `hasCapability` (UX only; the server is the gate).

## Proposed role matrix (recommendation, see D2-D4)

| Area                                                                                                    | Owner (`org:admin`)                     | Professional (`org:member`) |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------- | --------------------------- |
| Shop settings: name, address, timezone, grid step, hold, cancellation window (`account.updateSettings`) | yes                                     | no                          |
| Staff: invite, remove, change role, deactivate                                                          | yes                                     | no                          |
| Services: create, edit price/duration, deactivate                                                       | yes, for any professional               | no (read-only)              |
| Weekly hours (`schedule.setWeekly`)                                                                     | yes, for any professional               | no (read-only)              |
| Full-day exceptions / vacations (`schedule.createException`)                                            | yes, for any professional               | D4                          |
| Agenda of every professional, shop income and attendance totals                                         | yes                                     | no                          |
| Own agenda: view day, manual appointment, block a slot, cancel, mark attendance                         | yes (if the owner also attends clients) | yes                         |
| Own reminders, waitlist, notifications, push                                                            | yes                                     | yes                         |
| Own clients and notes                                                                                   | yes, all clients of the shop            | own clients only            |
| Own profile (name, photo, bio) and gallery                                                              | yes, any professional                   | own only                    |
| Own income summary                                                                                      | yes                                     | yes (D3)                    |
| Billing / plan                                                                                          | yes                                     | no                          |

Not proposed (YAGNI): a receptionist role, custom Clerk roles/permissions, per-barber overrides.

## Open decisions

- D1. RESOLVED 2026-11-24 (L3, L5): public URLs `/{shopSlug}` and `/{shopSlug}/{professionalSlug}`; professionals are tabs and every tab is a real route. The shop owns its page and the clients made there. The slug belongs to the person: joining a shop keeps it, and no client data migrates (T8).
- D2. RESOLVED 2026-11-24 (L5): the owner may take their own bookings. Without active services and weekly hours they have no availability in the shop.
- D3. Does a professional see their own income? Recommendation: yes.
- D4. Can a professional mark their own day off / vacation, or only the owner? Recommendation: yes for own one-off blocks (already `booking.createBlock`), full-day exceptions owner only.
- D5. Billing per active barber: price and whether the owner without a professional counts. Recommendation: count active professionals only.
- D6. RESOLVED by D1: the shop public page is in scope. Open part: does the shop page offer "cualquier profesional" (the engine exists)? Recommendation: later; first the tabs.
- D8. RESOLVED 2026-11-24 (L7): leaving a shop. (a) The professional record in the shop is deactivated; clients, notes, bookings and income history stay with the shop. (b) Upcoming bookings must be reassigned or cancelled by the owner before the deactivation completes (clients keep their `/reserva/{token}` link). (c) The slug goes back to the person: their individual account (existing or new) takes it, and `/{slug}` serves their individual page again. (d) `/{shopSlug}/{slug}` stays the shop's: it renders the shop page with "{Nombre} ya no atiende en {Negocio}" and the other professionals' tabs; it never redirects to the professional (the shop does not send its clients to a competitor). Technically the deactivated record releases the slug (nullable slug or an archived value; decided in T6).
- D9. OPEN (L7): service-first booking. Interview guide: `docs/research/aesthetic-center-interview.md`. Aesthetic centers and massage book "masajes a las 5", not "con Alejandra". `computeAnyProfessionalSlots` (union of professionals' slots, tested) exists, but services are per professional (ADR 0003, `booking(professional_id, service_id)` FK). Service-first needs a shop catalog (service at account level + which professionals perform it), which changes the service model and must be decided BEFORE T3 builds owner-managed services. Rooms/cabins/equipment as a second constraint: out of scope until real centers confirm they need it.
- D7. Professional slug uniqueness: keep it global (no migration, simplest) or per shop? Recommendation: keep global; shop slugs join the same namespace.

## Specs

- S1. A user can create a shop: a Clerk organization where they are `org:admin` and an `Account kind=shop, clerkOrgId=<org>`. (D2)
- S2. With an active organization, panel procedures resolve the account from `ctx.auth.orgId` (never client input) and the professional from `(accountId, ctx.auth.userId)`; `ctx` carries the role. Without one, the individual flow is unchanged.
- S3. The owner invites a professional by email; on first sign-in after accepting, the professional completes a short onboarding that creates their `Professional` in the shop.
- S4. Every procedure in the matrix is gated by one capability in `capabilities.ts` via the procedure, never ad hoc. A professional calling an owner action gets `FORBIDDEN` "No tenés permisos para realizar esta acción".
- S5. Owner actions on another barber take `professionalId` as input and reject (NOT_FOUND) any id outside `ctx.accountId`.
- S6. The owner sees a professional selector on the agenda and shop totals; a professional never sees another professional's data.
- S7. The owner can deactivate a professional: membership revoked, `Professional.isActive=false`, public link stops taking bookings, history kept.
- S8. Access (trial/paid/expired) is per shop account and applies to all members; the demo never becomes a shop.
- S9. Public pages: `/{shopSlug}` shows the business and one tab per active professional; `/{shopSlug}/{professionalSlug}` is a real server-rendered route with that professional selected (shareable link, own metadata/OG, in the sitemap). Switching tabs changes the URL. Individual accounts keep `/{slug}`.
- S10. The shop owns its clients: client list, notes and bookings are shop data (the owner sees all; a professional sees their own).
- S11. An individual professional who joins a shop keeps their slug: it moves to their shop professional record; their individual data stays in the individual account (no migration); while active in the shop, `/{slug}` redirects to `/{shopSlug}/{slug}`.
- S12. The owner has a professional record and appears as a tab only when they have at least one active service and weekly hours; otherwise they only manage. (D2)
- S13. Leaving a shop follows D8.

## Tasks

| ID  | Specs   | Slice (DB -> API -> UI)                                                                                                                                                          | Route  | Status  |
| --- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------- |
| T0  | all     | ADR 0007 "shops reopened" + resolve D1-D6                                                                                                                                        | inline | pending |
| T1  | S1      | Shop onboarding: Clerk org creation, shop account, optional owner professional, OrganizationSwitcher in panel                                                                    | inline | pending |
| T2  | S2, S8  | `resolveShop` resolver + `shopProcedure(capability)`; `account.me` returns kind + role; owner uses the existing panel as a barber                                                | inline | pending |
| T3  | S4, S5  | Capability map update (`manage_settings`, `manage_schedules`, `view_shop_income`, ...); gate services, schedule, settings; `professionalId` input validated by account           | inline | pending |
| T4  | S6, S10 | Agenda professional selector + shop totals for owners; UI hides forbidden actions via `@acme/api/capabilities`                                                                   | inline | pending |
| T5  | S3      | Invitations (Clerk) + member onboarding creating the professional                                                                                                                | inline | pending |
| T6  | S7, S13 | Deactivate/remove professional (D8: reassign/cancel upcoming bookings, release the slug, "ya no atiende acá" on the shop tab); `/admin` shows active professional count per shop | inline | pending |
| T7  | S9      | Shop public pages: `/{shopSlug}` + `/{shopSlug}/{professionalSlug}` as routed tabs (nested layout, `RESERVED_SLUGS`, OG, sitemap, middleware public paths)                       | inline | pending |
| T8  | S11     | Individual joins a shop: slug transfer + `/{slug}` redirect; no data migration                                                                                                   | inline | pending |
| T9  | -       | Landing retargeted to multi-staff businesses (after the shops release)                                                                                                           | inline | pending |
| T10 | -       | Docs sweep: feature docs and package CLAUDE.md say "professional"/"business" instead of "barber" (entry docs done 2026-11-24)                                                    | inline | pending |

Risk: item 2 (auth, guards, tenancy) for T2, T3, T5; item 1 for T6/T8 (slug moves between existing records) and if T1/T5 need a migration; item 3 for T7/T8 (public URLs others already shared). Each gets its own commit and the integration tests that prove a member of shop A cannot read or write shop B, and a barber cannot run an owner capability.

## Log

- L1 (2026-11-24, user): "Ahora quiero hacer la parte de shops de la aplicación para que más de una persona de la misma organización pueda ver la agenda y yo meterle la parte de roles y RBAC. Que solo admins puedan editar servicios y horarios, etc. Recomiéndame acciones que ahora solo vería el admin y que veria un member. Que hay hecho hasta ahora y que se necesita, crea una plan en .md para esto si es necesario"
- L2 (2026-11-24): inventory done from code (capabilities.ts, trpc.ts, schema, ADR 0003/0006). Plan written; next step is T0 (decisions D1-D6).
- L3 (2026-11-24, user): "Que los links y clientes pasen a ser de el shop.osea que en la página haya /{slugshop}/{slugprofesional} y que sean tabs pero al mismo tiempo sean páginas que no solo vivían en el estado de react. Además esto ya no es solo de barberos ahora es un SaaS multi rubros, recuérdalo. Para manicuristas, peluquerías, centros de estetica, masajistas, etc. Lo de la landing va a tener que cambiar después de este release de admins. Ya que hay que apuntar a ese tipo de negocios que ya manejan agenda, los barberos independientes le están dando poca utilidad a la app, no son mi cliente ideal"
- L4 (2026-11-24): ADR 0007 written; entry docs (root CLAUDE.md, README, PRODUCT.md, start-here, apps/nextjs CLAUDE.md audience line, docs index, ADR 0006 status) updated to the multi-trade, multi-staff target. Added S9-S11, T7-T10, D7.
- L5 (2026-11-24, user): "Si el profesional antes trabajaba solo y se une a un shop, que conserve su slug. Si no va a tener que cambiarlo y eso sería una migración de sus clientes y no conviene. Además que pasa si un profesional se va de un shop? Su link deja de tener la parte de el slug del shop? Esa parte ayúdame a definirla, cuál sería la mejor decisión. Un dueño puede tener sus propios turnos si así lo desea, si no configura sus servicios y sus horarios no tiene disponibilidad en el shop."
- L6 (2026-11-24): verified `/reserva/{token}` uses `Booking.accessToken`, not the slug, so moving a slug breaks no client link. D2 resolved, D1 refined (slug belongs to the person, data to the account), D8 proposed, S11-S13 and T6/T8 updated; ADR 0007 consequence updated.
- L7 (2026-11-24, user): "Confirmo. Pero falta una cosa, en centros de estetica, no se sacan turnos como en un peluquería, vos decir quiero turno para masajes a las 5. No quiero turno con Alejandra. No sé si me entiendo la agenda está ligada a un servicio no tanto a un profesional, osea esa parte es más compleja. O me estaría adelantando, estaría bueno aplicarlo solo entonces a manicuristas independientes? O irme directo a centros de estetica (pagan más)"
- L8 (2026-11-24, user): "Podría hablar con un centro de estetica antes de construir. [...] Ahí te corrijo las manicuras si son mi cliente ideal porque todo lo hacen cor turno, dicen en su bio que atienden con turno por adelantado". Interview guide written; ADR 0007 and entry docs corrected: ideal customer = businesses with staff + independents who work strictly by appointment (manicurists first). D9 blocks only T3 (services) and T7 (shop booking flow).
