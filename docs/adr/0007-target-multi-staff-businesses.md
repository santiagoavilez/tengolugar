# ADR 0007: The target is multi-staff appointment businesses, any trade

Status: accepted (2026-11-24). Supersedes the launch focus of [ADR 0006](0006-mvp-for-independent-barbers.md) and the "nothing moves" rule of [ADR 0003](0003-accounts-individual-and-shop.md) for professionals who belong to a shop. The account model (`individual | shop`) is unchanged.

## Context

- The product started as an agenda for independent barbers. They are using it little: most do not run a real agenda (walk-ins) and get small value from it.
- Independent professionals who work strictly by advance appointment (manicurists and nail artists: "atiendo con turno previo" in their bio) do get the value: every client books ahead. Corrected 2026-11-24.
- Businesses that already work with an agenda and several staff get the most value: manicure and nail studios, hair salons, beauty and aesthetic centers, massage therapists, barbershops, and similar trades.
- Those businesses need several people of one organization to see the agenda, with an owner who controls services, hours and staff.

## Decision

- **Tengo Lugar is a multi-trade SaaS for appointment businesses.** The ideal customer is whoever works strictly by advance appointment: (1) businesses with staff (a `shop` account: a Clerk organization with an owner and professionals) such as aesthetic centers, salons and massage, and (2) independent professionals who only work by appointment, manicurists and nail artists first (`individual` accounts). Walk-in trades (most independent barbers) stay supported but are not the focus.
- **No trade is the default.** Docs, code comments and user-facing copy say "profesional" / "professional", "negocio" / "business", "servicio", "turno". Barbers are one example among others, never the main one. Existing identifiers and file names that say `barber` stay until a slice touches them (renaming them is not a goal by itself).
- **In a shop, the shop link and the clients belong to the shop.** The business owns `/{shopSlug}`, its tabs and the client base built there; the professional's personal slug stays theirs (see Consequences).
- **Public URLs:** the shop page is `/{shopSlug}` and each professional is `/{shopSlug}/{professionalSlug}`. Professionals appear as tabs on the shop page, and every tab is a real route (deep-linkable, shareable, server-rendered), not React state. Individual accounts keep `/{slug}`.
- **Roles:** `org:admin` (owner) and `org:member` (professional), policy in `packages/api/src/auth/capabilities.ts` only. The plan and role matrix live in `odd/tasks/shops-rbac.md`.
- **Landing:** it still speaks to independent professionals; it is retargeted to multi-staff businesses after the shops release.

## Consequences

- `docs/evaluation-2026-11.md` (owner + staff as first client) is closer to the target again than ADR 0006 was.
- `/{shopSlug}` shares the top-level namespace with individual `/{slug}` and `RESERVED_SLUGS`: one slug namespace across shops and individual professionals.
- **The slug belongs to the person; the data belongs to the account that produced it** (refined 2026-11-24). A professional who joins a shop keeps their slug: it moves to their professional record in the shop, nothing else moves (no client or booking migration). Their individual history stays in their individual account; client booking links (`/reserva/{token}`) never depend on the slug. While in a shop, `/{slug}` redirects to `/{shopSlug}/{slug}`. Leaving a shop (D8 in `odd/tasks/shops-rbac.md`, confirmed): the shop keeps clients, bookings and history; the owner reassigns or cancels upcoming bookings; the slug returns to the person; `/{shopSlug}/{slug}` stays the shop's and says the professional no longer works there, never redirecting to them.
- `capabilities.ts`, `orgProcedure` and the shop half of the schema stop being dormant.

## Alternatives considered

- **Keep focusing on independent barbers:** rejected, low usage and low value for them (walk-ins).
- **Professionals keep their link and clients inside a shop** (ADR 0003 as written): rejected by the owner on 2026-11-24; the business is the customer and owns its clients.
- **Tabs as client-side state only:** rejected, each professional needs a URL clients can share and search engines can index.
