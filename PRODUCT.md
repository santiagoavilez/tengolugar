# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Businesses with staff that already work by appointment, in Argentina, starting in General Roca and Neuquén: nail and manicure studios, hair salons, beauty and aesthetic centers, massage therapists, barbershops. The owner runs services, hours and staff; each professional works with their hands busy and answers WhatsApp between clients. Independent professionals who work strictly by advance appointment, manicurists and nail artists first, are also ideal customers; walk-in trades such as most independent barbers are not the focus (ADR 0007, 2026-11-24). The landing still speaks to independent professionals until it is retargeted after the shops release. User-facing copy never names a single trade: "profesional", "tu local", "servicio", "turno".

## Product Purpose

Tengo Lugar is the professional's booking agenda. Clients book from the professional's public link at any hour, without creating an account; the professional gets a notice on the phone; when someone cancels, the waitlist is notified. Success means fewer empty slots and no-shows, and less time spent answering messages.

## Positioning

The link and the clients belong to the professional: they can leave with them, and the product never messages their clients to bring them back. Founders get the setup in person. The price is about what one appointment costs.

## Operating Context

Mobile first: mid-range Android phones on mobile data. The professional opens it between clients, often one-handed. The client opens the professional's link from WhatsApp or Instagram.

## Capabilities and Constraints

- Public booking link, agenda by day and week, time blocks, waitlist, client cancellation and rescheduling from their link, no-show history per client, push notices to the professional.
- WhatsApp reminders and booking codes come from the Tengo Lugar number and exist only while `WHATSAPP_BOOKING_CODE` is on; copy promises them only then.
- Pricing: Free ($0, unlimited bookings), Básico ($10.000 per month) and Pro ($20.000 per month), 14 days free with Pro, no card, no lock-in, cash or transfer (`docs/product/PRICING.md`). Founder offer for the first 10 professionals: price frozen 12 months and in-person setup; spots left are updated by hand (`SITE.founder`).
- Access: after the trial or a lapsed payment the panel becomes read-only and the link stops taking new bookings.

## Brand Commitments

- Name: Tengo Lugar. Deep green `#1F5640` primary, Plus Jakarta Sans.
- Voice: Argentine voseo, short sentences, plain words of someone who works with clients all day. No tech jargon ("plataforma", "SaaS", "optimizá tu gestión").
- Never name competitors.

## Evidence on Hand

- The demo account (`/demo`, `/probar`, a beauty studio: brows, lashes, facials) and real screenshots of it in `apps/nextjs/public/landing/`.
- No testimonials, customer logos, figures or counters exist yet. Never invent them; the testimonials component stays hidden until real ones arrive.

## Product Principles

1. The professional keeps working: every flow must work in seconds, one-handed.
2. Say only what the product does today.
3. The professional owns the link and the clients.
4. Cheap to run on a weak phone and a weak connection.

## Accessibility & Inclusion

Text contrast of at least 4.5:1, alt text on every screenshot, keyboard reachable controls, and motion that respects `prefers-reduced-motion`.
