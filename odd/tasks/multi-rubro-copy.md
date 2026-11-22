# Multi-trade copy (Tengo Lugar beyond barbers)

Objective: user-facing copy, metadata and SEO speak to any professional who works with appointments (nails, lashes, brows, hair, beauty), not only barbers. Branch `chore/multi-rubro-copy`. Copy only: no schema, tRPC names, API contracts, colours, fonts or features.

## Specs

- S1 Vocabulary: Barbero/Barbera -> Profesional; Barbería/Mi barbería -> Mi negocio (a place: "tu local"); Corte/Cortes -> Servicio/Servicios; Cliente stays.
- S2 Landing hero: "Dejá de agendar turnos por WhatsApp"; "Compartí tu link, tus clientes eligen día y horario, y les llega el recordatorio solo. Menos mensajes, menos ausencias."; button "Crear mi agenda gratis"; "30 días gratis · Sin tarjeta"; benefits "Reservas las 24 horas." / "Recordatorio por WhatsApp." / "Tu agenda en el celular."; "Para uñas, pestañas, cejas, peluquería, estética y más."
- S3 SEO: title "Tengo Lugar · Agenda online con recordatorios por WhatsApp"; description "Tus clientes reservan solos desde tu link y reciben un recordatorio por WhatsApp. Para uñas, pestañas, peluquería y estética. 30 días gratis." WhatsApp wording only while `WHATSAPP_BOOKING_CODE` is on (existing copy rule).
- S4 Public routes, WhatsApp templates (`booking_code`, `booking_reminder`) and backend identifiers stay unchanged.

## Tasks

- T1 S1-S4 copy, tests and docs: inline, done.
- T2 Demo account seed (`packages/api/src/modules/demo/demo-seed.ts`: "Barbería del Centro", Corte/Barba services, bio) and the landing screenshots (`public/landing/*.png`, captured from that demo) still show barber content: pending a product decision on the demo's trade.

## Log

- L1 2026-11-22 user request: "sacar toda referencia a barberos del frontend (Tengo Lugar pasa a multi rubro)" with the copy above; "Si hay mejores copys avísame, en todas las secciones la idea es que la app convierta a cualquier rubro".
- L2 2026-11-22 Off-flag variants kept for the title, description and the hero's reminder benefit, so the page never promises WhatsApp while the sender is off.
