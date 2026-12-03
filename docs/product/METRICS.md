# Separate service value, money received, and booked value

Keep day, week and month summaries available at every proposed tier. Do not call any booking total cash received or net profit without appropriate evidence.

## What is in the app

- Agenda day/week and [month summary](../../apps/nextjs/src/app/agenda/_components/month-summary.tsx) show expected/collected values. In `booking.service.ts`, [summarize](../../packages/api/src/modules/booking/booking.service.ts) excludes no-shows from expected value and totals completed rows as collected. The [income card](../../apps/nextjs/src/app/agenda/_components/income-summary.tsx) labels this **Cobrado**. A completed attendance row is not a payment record; end-to-end proof of funds is absent.
- [Agenda behavior](../features/agenda.md) accounts by start date in business local time. New appointments snapshot service price; legacy null snapshots can fall back to today's service price. Whole currency units are stored as integers in [booking schema](../../packages/db/src/schema/booking.ts). Historical appointments have their own completion path and should not send reminders.
- Day and week expected totals can include live pending deposits. The month summary uses `listAttendance`, whose status filter excludes all pending deposits. Decide and test a single policy across periods; in the meantime, reports are not directly comparable when active holds exist.
- [WhatsApp admin reporting](../features/reminders-notifications.md#whatsapp-sends-and-estimated-cost) measures logged send attempts and estimated cost in a UTC reporting month; it is not a provider invoice or a delivery confirmation. Keep this unit distinct from the business-local calendar used for appointments.

## Reporting contract to approve

| Metric | Definition to validate | Do not do |
| --- | --- | --- |
| Recorded service value | Sum the recorded service prices of completed visits by currency and start date | Assume completion proves payment, or silently reprice history |
| Cash received | Verified, recorded payments less refunds, with partial payments and deposits reconciled once | Count a deposit both separately and in full service cash; count proof uploads as verified payment |
| Booked value | Value of eligible future appointments in the view range, with pending deposits separately identified | Describe estimates as cash or net profit |

If only attendance data exists, relabel or explain the current calculation before introducing any ledger. Agree on treatment of discounts, cancellations, no-shows, expired holds, historical visits and null prices. Use exact amounts (integers with a named unit or an exact decimal), same-currency sums and a documented local-week boundary. Validate local day/week/month edges, accounts with different time zones, new price vs. snapshot, attendance corrections, partials/refunds and an isolated second account. See [MET-001](../audit/BACKLOG.md).

## Beta measurement

| Signal | Suggested denominator or window |
| --- | --- |
| Signup and activation | Eligible professional accounts; completed profile + first valid appointment, with activation window to approve |
| Active and retained | Account with meaningful agenda or public booking activity in a rolling window; 30-day retention by activation cohort |
| Adoption and capacity | Manual vs. online booking mix, completed appointments, and share of active businesses over 40 tentative eligible bookings/month |
| Commercial signal | Willingness to pay separately from paid conversion; churn among paying businesses only |
| Unit economics | Monthly attributable messaging spend and cost per active account; aggregate unattributed sends separately |
| Usefulness | Completed visits, booked vs. open time and average recorded service value, once the definitions are trusted |

Report numerator, denominator, date range and data completeness together. Use synthetic examples in validation. For public reports use aggregate data, suppress small identifiable cohorts and never publish individual revenue/contact data; don't attribute income generated to the app merely because it recorded it. The handoff's usage numbers and target metrics are not a baseline. See [MET-002 and PRC-001](../audit/BACKLOG.md).
