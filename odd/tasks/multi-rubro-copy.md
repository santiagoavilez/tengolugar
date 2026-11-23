# Multi-trade copy (Tengo Lugar beyond barbers)

Objective: user-facing copy, metadata and SEO speak to any professional who works with appointments (nails, lashes, brows, hair, beauty), not only barbers. Branch `chore/multi-rubro-copy`. Copy only: no schema, tRPC names, API contracts, colours, fonts or features.

## Specs

- S1 Vocabulary: Barbero/Barbera -> Profesional; Barbería/Mi barbería -> Mi negocio (a place: "tu local"); Corte/Cortes -> Servicio/Servicios; Cliente stays.
- S2 Landing hero: "Dejá de agendar turnos por WhatsApp"; "Compartí tu link, tus clientes eligen día y horario, y les llega el recordatorio solo. Menos mensajes, menos ausencias."; button "Crear mi agenda gratis"; "30 días gratis · Sin tarjeta"; benefits "Reservas las 24 horas." / "Recordatorio por WhatsApp." / "Tu agenda en el celular."; "Para uñas, pestañas, cejas, peluquería, estética y más."
- S3 SEO: title "Tengo Lugar · Agenda online con recordatorios por WhatsApp"; description "Tus clientes reservan solos desde tu link y reciben un recordatorio por WhatsApp. Para uñas, pestañas, peluquería y estética. 30 días gratis." WhatsApp wording only while `WHATSAPP_BOOKING_CODE` is on (existing copy rule).
- S4 Public routes, WhatsApp templates (`booking_code`, `booking_reminder`) and backend identifiers stay unchanged.

## Tasks

- T1 S1-S4 copy, tests and docs: inline, done.
- T2 Demo account as a beauty studio (`packages/api/src/modules/demo/demo-seed.ts`: "Estudio de estética Centro", brow, lash and facial services, bio, client names) and the landing screenshots re-captured from it (`public/landing/*.png`): inline.

## Log

- L1 2026-11-22 user request: "sacar toda referencia a barberos del frontend (Tengo Lugar pasa a multi rubro)" with the copy above; "Si hay mejores copys avísame, en todas las secciones la idea es que la app convierta a cualquier rubro".
- L2 2026-11-22 Off-flag variants kept for the title, description and the hero's reminder benefit, so the page never promises WhatsApp while the sender is off.
- L3 2026-11-22 user: "Que la demo sea de un estudio de estetica. Vuelve a correr los e2e si se acaba la memoria ram cierra chrome". Demo kept the name Nico Ferreyra at first (renamed in L5) and the durations of the old services, so the seed's non-overlap invariants hold.
- L4 2026-11-22 user: "Arregla la falla de los domingos en un commit aparte, corre también pnpm test:integration y luego pasarle una pasada por impecable, critique, audit y polish". Polish: day rail moved right after the offer, bold primary CTA, header CTA "Crear mi agenda gratis" (one label per destination), "tu local" replaced on the landing (home-based professionals), PRODUCT.md audience updated.
- L5 2026-11-22 user: "Cambia el nombre para la demo, un nombre de mujer". Demo professional renamed to Vicky Ferreyra (landing, /probar, reminder example, seed, screenshots).
