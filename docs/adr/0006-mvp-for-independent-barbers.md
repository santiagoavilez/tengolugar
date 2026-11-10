# ADR 0006: The MVP targets independent barbers who rent a chair

Status: accepted (2026-11-10). Narrows the launch scope of [ADR 0003](0003-accounts-individual-and-shop.md); the data model is unchanged.

## Context

- The first people who will try the product are barbers who rent a chair in a shop and work on their own. Each one has their own clients, prices and schedule.
- The owner of that shop is not interested in the app yet.
- `docs/evaluation-2026-11.md` still describes a first client "owner + 8 barbers". That is out of date: the real first users are individual accounts.

## Decision

- The MVP is built for **`individual` accounts only**. Shop accounts (owner, several barbers, "any barber", owner view) stay in the schema and are not built until a shop owner asks for them.
- Launch order for the MVP (gaps found on 2026-11-10):
  1. Public landing page, terms of service and privacy policy.
  2. Abuse limits on the public endpoints (booking, cancel, waitlist) beyond the per-phone cap.
  3. Branding: name, domain, icons, share image (owned by the user).
  4. Client reschedule from the booking link.
  5. A cancellation window set by the barber.
  6. Automatic WhatsApp reminders.
  7. Deposits ("seña") **last**: the schema has `pending_deposit`, `depositAmount` and `transferAlias`, but there is no UI and barbers do not ask for it yet.
- Copy on public pages speaks to independent barbers: the link, the clients and the agenda are theirs, even if they move to another shop.

## Consequences

- No owner view, invitations, roles or per-barber billing in the MVP. `capabilities.ts` and `orgProcedure` stay unused.
- Revisit when a shop owner wants to use the app or pay for their barbers.
