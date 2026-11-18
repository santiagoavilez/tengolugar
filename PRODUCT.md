# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Barbers who rent a chair (box) or work alone, in Argentina, starting in General Roca and Neuquén. They cut with the clippers in hand and answer WhatsApp between clients. Shop owners are a later audience, not the primary one.

## Product Purpose

Tengo Lugar is the barber's booking agenda. Clients book from the barber's public link at any hour, without creating an account; the barber gets a notice on the phone; when someone cancels, the waitlist is notified. Success means fewer empty slots and no-shows, and less time spent answering messages.

## Positioning

The link and the clients belong to the barber: they can leave with them, and the product never messages their clients to bring them back. Founders get the setup in person. The price is the same as one haircut.

## Operating Context

Mobile first: mid-range Android phones on mobile data. The barber opens it between cuts, often one-handed. The client opens the barber's link from WhatsApp or Instagram.

## Capabilities and Constraints

- Public booking link, agenda by day and week, time blocks, waitlist, client cancellation and rescheduling from their link, no-show history per client, push notices to the barber.
- WhatsApp reminders and booking codes come from the Tengo Lugar number and exist only while `WHATSAPP_BOOKING_CODE` is on; copy promises them only then.
- Pricing: $20.000 per month, 30 days free, no card, no lock-in, cash or transfer. Founder offer for the first 10 barbers: price frozen 12 months and in-person setup; spots left are updated by hand (`SITE.founder`).
- Access: after the trial or a lapsed payment the panel becomes read-only and the link stops taking new bookings.

## Brand Commitments

- Name: Tengo Lugar. Deep green `#1F5640` primary, Plus Jakarta Sans.
- Voice: Argentine voseo, short sentences, plain words a barber uses.
- Never name competitors.

## Evidence on Hand

- The demo account (`/demo`, `/probar`) and real screenshots of it in `apps/nextjs/public/landing/`.
- No testimonials, customer logos, figures or counters exist yet. Never invent them; the testimonials component stays hidden until real ones arrive.

## Product Principles

1. The barber keeps cutting: every flow must work in seconds, one-handed.
2. Say only what the product does today.
3. The barber owns the link and the clients.
4. Cheap to run on a weak phone and a weak connection.

## Accessibility & Inclusion

Text contrast of at least 4.5:1, alt text on every screenshot, keyboard reachable controls, and motion that respects `prefers-reduced-motion`.
