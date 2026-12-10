# Measure usage before changing access or collecting charges

**All new tiers and prices below are hypotheses in ARS per month, not approved offers.** Do not edit pricing copy, enforce quotas, start automated billing, or change access as part of this audit.

## What the repository does today

The landing `Pricing` component advertises a single monthly price (ARS 20,000 in [SITE.monthlyPrice](../../apps/nextjs/src/lib/site.ts)), a 30-day trial with no card, cash/transfer payment, a founder offer for the first ten professionals with price frozen for twelve months, and a referral month conditional on a paying referral. That is source copy, not proof of current prices paid, eligibility, or live deployments.

[Access](../features/access.md) is stored as trial/active/suspended plus an end date and administered manually. Expired accounts are mostly read-only and can cancel existing bookings; new public bookings and public rescheduling are refused. The proposed policy explicitly preserves legitimate rescheduling even after a downgrade, so reuse of the current expiry guard is not a drop-in policy. No subscription checkout or Free/Básico/Pro entitlement catalog was found in the inspected access paths. [Gallery](../../packages/api/src/modules/gallery/gallery.service.ts) enforces one limit of 12, not a tier limit. [Manual reminders, WhatsApp attempts and cost estimates](../features/reminders-notifications.md) already exist as operational features, not plan entitlements. Transfer deposits are not SaaS billing.

## Usage caps in force (2026-12, single plan)

Every account, trial or paid, gets per UTC calendar month (the month `/admin` shows): 200 automatic WhatsApp reminders and 200 agenda copilot calls. Past the reminder cap the booking stays in the professional's manual WhatsApp list (`wa.me`), which the agenda already shows for every client without push; nothing is lost. Past the copilot cap the assistant answers «Llegaste a las 200 consultas del asistente de este mes. Se renuevan el 1.° del mes que viene.» and the rest of the agenda keeps working. Rules: [reminders](../features/reminders-notifications.md#business-rules-and-limits), [copilot](../agenda-copilot-local.md). Feature doc: [`odd/tasks/copilot-production.md`](../../odd/tasks/copilot-production.md) (S9, S10).

## Direction to validate

| Capability                                    | Free | Básico    | Pro           |
| --------------------------------------------- | ---- | --------- | ------------- |
| Proposed price (ARS/month)                    | 0    | 9,900     | 29,900        |
| Bookings/month                                | 40   | Unlimited | Unlimited     |
| Manual agenda, online booking and public page | Yes  | Yes       | Yes           |
| Daily, weekly and monthly income summaries    | Yes  | Yes       | Yes           |
| Manual WhatsApp draft (`wa.me`)               | Yes  | Yes       | Yes           |
| Gallery photos                                | 3    | 6         | 12            |
| Automatic reminders                           | No   | No        | 200 included  |
| Outbound WhatsApp verification                | No   | No        | Yes           |
| Manual transfer deposits / Mercado Pago       | No   | No        | Yes, proposed |
| Tengo Lugar fee on deposits                   | 0%   | 0%        | 0%            |

Deposits may still incur processor fees if payments are integrated later. A customer transfer for a booking, provider-connected checkout for a deposit, and billing the professional for SaaS access are three different flows. Evaluate an ARS 5,000 Básico or ARS 4,900 founder rate for six months only as alternatives to test, not replacements for published commitments. Defer Pro+ (indicative ARS 59,900 / 400 reminders) and staff pricing until actual demand and costs justify them.

## Decisions before enforcement

1. **Count and clock:** manual vs. online, canceled/no-show vs. completed, retries, legitimate reschedules, historical visits, imports; business vs. professional; local calendar month vs. billing cycle. Shadow-count the proposed 40 limit and compare the previously discussed 80/month or 20/week without blocking.
2. **Limit behavior:** define warning, grace, public flow and support path before any lockout. Never discard bookings or remove access to history, export, cancellation or legitimate rescheduling because of plan changes. Honor prior commitments; plan a no-surprise transition for existing beta users.
3. **Cost and consent:** record approved message budgets and alerts; differentiate reminders, OTPs and cancellation notices. Define overage policy and explicit approval. Don't infer billed cost from send attempts or turn off promised notifications silently. Check current provider terms and rates through official sources before pricing decisions.
4. **Small implementation after approval:** keep commercial catalog, subscription state, beta flags and consumption separate. Only introduce a small centralized server-side capability rule when a real policy is authorized. Verify retries, concurrency, rollover/time zones, direct API calls, downgrade, and preservation of existing workflows using synthetic data.

Measure provider cost by category/country, auth, DB, hosting, storage and support, plus taxes and processing where applicable. Compare monthly contribution per active business, not an assumed gross margin. See [PRC-001 and PRC-002](../audit/BACKLOG.md) for delivery; automated subscriptions, invoices, coupons and proration are deferred.
