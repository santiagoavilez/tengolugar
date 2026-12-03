# A useful agenda for every appointment-based business

Tengo Lugar helps professionals in Argentina and Latin America run an appointment book, take public bookings, and understand the value of the work they perform. The product goal is to make basic scheduling and reporting affordable even for professionals with a small or irregular volume, and fund that access with a sustainable managed SaaS.

## Who it serves

| Audience | Job to be done | Phase 0 implication |
| --- | --- | --- |
| Independent appointment-based professional | Set hours and services, share a booking link, record visits, and see their agenda and summaries | A working individual flow is the best place to validate onboarding and continued use. Start with independent professionals who already work by appointment, including nail artists. |
| Appointment-based business with staff | Let an owner coordinate staff, services and availability while professionals work their own agendas | This is the accepted strategic target, not a shipped workflow. Validate real owner and staff needs before building it. |
| Client | Find an available appointment, get clear confirmation and manage an existing booking on mobile | Keep booking, transfer instructions and recovery clear. Don't make clients guess whether a booking is held or confirmed. |

[ADR 0007](../adr/0007-target-multi-staff-businesses.md) supersedes the original [independent-barber focus](../adr/0006-mvp-for-independent-barbers.md). Walk-in businesses are supported but not the primary target. Do not mistake legacy identifiers or early positioning for a trade restriction.

## Current snapshot versus direction

- Individual onboarding, agenda, public profile and booking, historical visit entry, manual reminders and attendance-based summaries exist in the repository. Read the [feature guides](../map.md) and [current architecture](../architecture/CURRENT.md) for the actual behavior.
- The current trial and manually administered access are not the proposed permanent Free tier. Transfer deposits manually reviewed by a professional are not payment processing. [Pricing](PRICING.md) records where current behavior diverges from beta hypotheses.
- Team workflows, commercial plans and public-source distribution are directions, not availability claims. The handoff reported three active professionals; Phase 0 did not verify the count or establish its time window.

## Market direction: Argentina first, Latin America later

The product starts in Argentina and aims to scale across Latin America. This is a direction, not a current capability and not a commitment to a launch date or country. No customers outside Argentina were reported (founder statement, 2026-12-03); until one is, Argentina stays the only supported market and no onboarding change is made for other countries. The Argentina-coupled parts are tracked in LATAM-001 in the [backlog](../audit/BACKLOG.md).

## Product boundaries

Preserve public links and historical data when expanding the product. Make access and payment states understandable, avoid charging during experiments without approval, and collect only the data needed to validate value. Stay with the current managed providers and vertical slices; technical portability, multi-location, payroll, inventory and AI automation are not near-term requirements.

Use [metrics](METRICS.md), [team discovery](MULTI_TENANT.md) and the [launch hypothesis](LAUNCH.md) to choose what to learn next. Track execution only in the [audit backlog](../audit/BACKLOG.md).
