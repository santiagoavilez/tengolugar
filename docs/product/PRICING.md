# Plans and usage limits

Decided 2026-12-15. Feature doc: [`odd/tasks/plans.md`](../../odd/tasks/plans.md). The limits live in one place, `PLAN_LIMITS` in [`@acme/db/access-rules`](../../packages/db/src/access-rules.ts); the landing prices in `SITE.prices` ([site.ts](../../apps/nextjs/src/lib/site.ts)).

## The plans

| Per UTC calendar month                          | Free      | Básico     | Pro        |
| ----------------------------------------------- | --------- | ---------- | ---------- |
| Price (ARS/month)                               | 0         | 10,000     | 20,000     |
| Bookings (manual and from the public link)      | Unlimited | Unlimited  | Unlimited  |
| WhatsApp messages (one bucket, see below)       | 0         | 80         | 200        |
| Agenda copilot (USD per professional, month)    | 1         | 1          | 1          |
| Gallery photos                                  | 3         | 6          | 12         |
| Transfer deposits (seña)                        | No        | No         | Yes        |

- **WhatsApp bucket:** booking codes, waitlist codes, automatic reminders and professional cancellation notices all draw from the same monthly count (`whatsapp-message.repository` `countSent`: sent and unconfirmed attempts). Once it is spent: the public page books without a code (like the demo), reminders stay in the professional's manual WhatsApp list, and a cancellation still cancels but sends no notice. Nothing is lost. Without a code a phone is unproven, so: a booking made then never gets the automatic WhatsApp reminder (its private link could reach a typo'd number), and a code-free waitlist join cannot replace someone's open entry.
- **Accepted limits:** two sends at the same moment can pass the cap by a message or two (the count is not serialized). Changing the professional's own WhatsApp in the profile still sends a paid code on any plan (rate-limited per user and per phone).
- **Copilot:** a cost cap instead of a call count (since 2026-12-15, `odd/tasks/copilot-cost-cap.md`): 1 USD per professional per Buenos Aires calendar month (0.5 USD on Free), at most 50 calls a day, and a global monthly budget (default 20 USD) that turns it off for everyone. Past the cap the assistant answers «Ya usaste el asistente incluido en tu plan este mes. Se renueva el 1.° del mes que viene.»; the rest of the agenda keeps working. Details: `docs/agenda-copilot-local.md`, "Spend limits".
- **Gallery:** past the limit new photos are refused; a downgrade never deletes photos.
- **Deposits:** outside Pro they cannot be turned on, and new bookings confirm on their own; stored settings are kept for when the account returns to Pro.

## Trial and lapsed access

- New accounts get a 14-day trial (`TRIAL_DAYS`) with Pro limits. A reused WhatsApp number starts on Free.
- A lapsed trial falls to Free with no grace. Paid access gets 10 days of grace, then Free. Free is NOT read-only: the agenda and the public link keep working.
- Only `suspended` blocks (read-only panel, no new public bookings).
- Payments are cash or transfer, outside the app. `/admin` sets the access dates and the paid plan (Básico or Pro); Free is derived, never set. Accounts that existed before migration `0040` were moved to Pro.

## Worst-case cost per account

WhatsApp costs about US$0.0299 per message (before card taxes) and a copilot call about 670 tokens. With the caps (80 or 200 messages, plus 1 USD of copilot per professional), the worst case is about US$3.4 per month on Básico and US$7.0 on Pro, below the price of either plan. Free gets half that copilot cost cap, 0.5 USD (no WhatsApp), so owners try the assistant and its real conversations feed the evals; anyone can open a Free account, so the per-professional cap and the global budget bound the cost. Revisit the numbers with the first month of real usage (`/admin` shows WhatsApp and copilot per account).

## Not done yet

- Reverse WhatsApp verification (the client sends a prefilled message to the Tengo Lugar number) to give Free a verified booking without a paid message: its own slice.
- The counts are not serialized: parallel sends can pass a limit by a few messages (`shortcut:` comments).
- Automated subscriptions, invoices, coupons and proration are deferred ([PRC-001 and PRC-002](../audit/BACKLOG.md)).
