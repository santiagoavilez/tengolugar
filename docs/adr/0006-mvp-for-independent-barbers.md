# ADR 0006: The MVP targets independent barbers who rent a chair

Status: superseded as the launch focus by [ADR 0007](0007-target-multi-staff-businesses.md) on 2026-11-24 (accepted 2026-11-10). WhatsApp booking code implemented 2026-11-15; parent checks and generated migration pending (`odd/tasks/whatsapp-booking-code.md`). Narrows the launch scope of [ADR 0003](0003-accounts-individual-and-shop.md); the account model is unchanged.

## Context

- The first people who will try the product are barbers who rent a chair in a shop and work on their own. Each one has their own clients, prices and schedule.
- The owner of that shop is not interested in the app yet.
- `docs/evaluation-2026-11.md` still describes a first client "owner + 8 barbers". That is out of date: the real first users are individual accounts.

## Decision

- The MVP is built for **`individual` accounts only**. Shop accounts (owner, several barbers, "any barber", owner view) stay in the schema and are not built until a shop owner asks for them.
- Launch order for the MVP (gaps found on 2026-11-10):
  1. Public landing page, terms of service and privacy policy.
  2. Abuse limits on the public endpoints (booking, cancel, waitlist) beyond the per-phone cap. Done 2026-11-11: per-IP limits counted in Postgres on every public mutation (`odd/tasks/abuse-limits.md`).
  3. Branding: name, domain, icons, share image (owned by the user).
  4. Client reschedule from the booking link. Done 2026-11-12 (`odd/tasks/reschedule-cancel-window.md`).
  5. A cancellation window set by the barber. Done 2026-11-12, same slice.
  6. Automatic WhatsApp reminders.
     - **WhatsApp confirmation code required for the MVP** (owner decision, 2026-11-11): a public booking is confirmed only after the client proves the phone number with a code sent by WhatsApp. Like automatic reminders, this depends on WhatsApp Business API approval. Per-IP limits only stop scripts: a person can still fill a barber's agenda by hand with invented numbers, and even two or three fake bookings cost the product its credibility. Once numbers are verified, the existing cap of 2 upcoming bookings per phone with the same barber becomes a real defense.
     - **2026-11-11:** revisit the per-IP limits when confirmation codes are introduced, because every attempt will send a paid message.
  7. Deposits ("seña") **last**: the schema has `pending_deposit`, `depositAmount` and `transferAlias`, but there is no UI and barbers do not ask for it yet.
- Copy on public pages speaks to independent barbers: the link, the clients and the agenda are theirs, even if they move to another shop.

## Pricing

- ARS 20,000 per month per barber. Billing is not built yet; until it is, it is collected outside the app.
- One plan for the MVP (decided 2026-11-11). Tiers (e.g. with and without automatic reminders) wait until there are paying barbers and the reminders exist.
- Founder price (decided 2026-11-11): 50% off the list price for the first 10 barbers, kept while they stay subscribed. It is a percentage, not a fixed amount, so it follows list price updates. In exchange, ask for a short monthly feedback call and permission to quote them.

## Roadmap additions (2026-11-10, from a competitor review)

Gaps found by comparing the barber panel and the public page with a competitor's demo. Reviews are excluded on purpose.

MVP (before showing it to barbers):

- **Live demo**: a seeded demo barber whose public page and panel anyone can try without signing up, with the data reset regularly. It is the landing's strongest asset.
- **Share kit** on the panel: a ready-made image for WhatsApp status and Instagram, a printable poster with a QR code to the booking link, and an optional logo upload. Poster and status image done 2026-11-15 (`/agenda/compartir`); the logo upload is deferred (`odd/tasks/share-kit.md`).
- **Day summary** on the agenda: clients today, expected income and collected income. Done 2026-11-13, with week and month totals in the agenda (`booking.day` `summary`, `booking.incomeSummary`; collected = appointments marked attended; each booking stores its price when created, so a price change never rewrites past days).
- **Client record** in Clientes: search by name or WhatsApp, notes (how they like the cut) and visit history.
- **Public page**: "open now / until HH:MM", today's next free times in the header, the price list and weekly hours visible before booking, a map with Google Maps and Waze buttons, and "Agregar al calendario" (.ics) on the confirmation.
- **Help** entry in the panel (how to share the link, turn on notices, install the app).

Post-MVP:

- **Gallery** of the barber's cuts (panel menu + public page section).
- **Color themes** for the public page and the panel.
- **Loyalty points** (each visit marked as attended adds points toward a discount).
- **Client install prompt** for the barber's page as an app.

## Consequences

- No owner view, invitations, roles or per-barber billing in the MVP. `capabilities.ts` and `orgProcedure` stay unused.
- Revisit when a shop owner wants to use the app or pay for their barbers.
