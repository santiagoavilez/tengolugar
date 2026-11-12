# Public page redesign: open status, prices, map, WhatsApp bar and gallery

Objective: redesign the barber's public page `/{slug}` as mockup option A (photo + sheet, fixed bottom bar) with option C's status chip, adding open status, starting price, embedded map, hours and a photo gallery managed from `/agenda`.
Branch `feat/public-page-redesign` from `main`. Delivery: `ask-on-risk` -> `feature-branch-chain` (L5): slice 1 = T1+T2, slice 2 = T3+T4, chained on `feat/public-page-redesign`, one final PR to `main`. Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`, Playwright e2e.
Mockups: https://claude.ai/artifact/5cdz6T59p4Ro4kEYZEjThT (artboard "A · Ficha con barra fija", chip from "C · Reserva primero").

## Specs

- **S1** Open status: "\"Abierto ahora / Cierra a las 20 / Abre mañana 9:00\": los horarios ya están cargados, así que sale casi gratis y es lo que más mira un cliente." Computed on the server from the weekly hours minus exceptions in the account zone, with an injected `now`. Open: "Abierto ahora · Cierra a las HH:MM" (touching shifts merge, so 09:00-13:00 + 13:00-20:00 closes at 20:00). Closed: "Cerrado · Abre hoy/mañana/el <día> H:MM" for the next opening within 7 days; no opening in 7 days: "Cerrado" only (assumption). Chip style from option C (L2).
- **S2** Prices: "Rango de precios (\"Cortes desde $X\"): lo prefiero al precio promedio. Un promedio entre un corte y un combo con barba no le dice nada a nadie." Shown as "Desde $X" with the lowest active service price (assumption: not every service is a cut). No services: nothing shown.
- **S3** Gallery: "Galería: cuesta más porque necesita una tabla nueva y subir varias fotos a Cloudinary. Es la feature más pesada." The barber adds and removes photos from a new Ajustes item "Fotos" (`/agenda/fotos`); at most 12 photos (assumption, from the mockup's "Ver las 12"); uploads reuse the signed Cloudinary flow and the per-user prefix check; removing a photo deletes it from Cloudinary. Gallery assets go under `{CLOUDINARY_FOLDER}/professionals/{clerkUserId}/gallery` (L4: "no deberia haber una forma mas ordenada de como se guardan las cosas en cloudinary? algo como que este separado en carpetas?"). The public page shows them as a horizontal strip ("Trabajos"); no strip without photos.
- **S4** Map: "Mapa embebido: puede ser un iframe de Google Maps con la dirección, sin API key." Section "Dónde está" with the iframe, the shop name and address, and "Cómo llegar" (existing `mapsUrl`). No address: no section.
- **S5** WhatsApp: "WhatsApp: ya está. Como mucho lo pasaría a un botón flotante o lo pondría más visible." Option A: a fixed bottom bar with a WhatsApp button and "Elegir día y hora" (scrolls to the booking flow). No WhatsApp: the bar shows only the booking button.
- **S6** Hours section (from mockup A): "Horarios" lists every weekday with its shifts, "Cerrado" for days without shifts.

## Tasks

| ID  | Specs              | Route  | Status | Commit  |
| --- | ------------------ | ------ | ------ | ------- |
| T1  | S1, S6             | inline | [x]    | 1236e68 |
| T2  | S1, S2, S4, S5, S6 | inline | [x]    | 6a969b3 |
| T3  | S3                 | inline | [ ]    |         |
| T4  | S3                 | inline | [ ]    |         |

T1: API, `publicBooking.profile` returns `hours` and `status` (pure `openStatus` in the availability domain). T2: web, header redesign, chip, price, map, hours, bottom bar. T3: gallery table (migration 0015) + API. T4: gallery web (`/agenda/fotos` + public strip), e2e and docs.
Route evidence: T1-T3 inline (each depends on the previous one's shape). T4 delegated to one bounded writer: long-session context backstop; parent fixes the T3 review advisories in packages/api + packages/db meanwhile (disjoint surfaces).
Risk: T3 item 1 (new migration) and item 2 (upload ownership check), own commit.

## Highest-priority follow-up (P0)

- [x] **P0 — Collect city and province in onboarding and profile editing; country is always Argentina.** As a barber, I need structured locality fields alongside street and number so clients can locate my shop without having to remember every detail in a free-text address. An incomplete address already caused the public map to fail geocoding.
  - Retain street and number; require city (free text with municipal suggestions) and province (closed list of 24 jurisdiction names). Country is fixed to Argentina, not stored or editable. No manual latitude/longitude.
  - Map and directions use street, city, province and Argentina, plus the location name. The readable location remains visible without the map.
  - Nullable columns leave existing rows untouched. Legacy profiles keep the original map query until both fields are provided and must complete them on the next profile save.
  - Booking snapshots and reservation pages remain out of scope; directory and proximity search are separate work.

## Log

- L1 (2026-11-12, the user): "sigamos con lo siguiente de turno barberias, ahora quiero que puedan agregar galeria a su pagina publica, ademas que salga el mapa y las demas mejoras de la pagina publica." Then via /design: "hace un rediseño de la pagina publica del profesional, que incluya las mejoras listadas [...] dame 3 opciones como mockups".
- L2 (2026-11-12, the user): "vamos con la opcion A con el estado como chip de la C."
- L3: `publicBooking.profile` returns services with prices but no hours; no "is open" helper existed; `subtract` (booking.service) is reused by moving it into the availability domain.
- L4 (2026-11-12, the user): "tambien no deberia haber una forma mas ordenada de como se guardan las cosas en cloudinary? algo como que este separado en carpetas? como lo hacen los proyectos serios y como lo haria un senior. Actualmente veo que todo esta en la media library sin carpetas". Evidence: `photo-upload.ts` already signs `asset_folder = {folder}/professionals/{clerkUserId}` (dynamic folders); root assets are likely older uploads or the flat "Assets" view. Gallery goes into a `gallery` subfolder (S3).
- L5 (2026-11-12, the user): delivery "Cadena sobre feature" (feature-branch-chain).
- L6: slice 1 (T1+T2) committed; checks: unit tests db/api/web at TEST_SHIFT_DAYS 0/1/365 (126/341/443 passed), public-booking integration 20 passed (listWeek mutation-checked), e2e public-booking.spec 7 passed, typecheck/format/build ok. Next: T3 gallery table + API.
- L7: T3 dda3ac6 native review (risk + reliability) approved and acknowledged (lineage review-245be033bedf8a23). Advisories fixed as follow-up: duplicate publicId (unique index + BAD_REQUEST), exact signature assertions restored. Others (prefix-only check, tiebreak test, router input validation test) left as informational. Migration number collides with PR #44 (0013/0014 there): regenerate after rebasing on main once #44 merges.
- L8 (2026-11-12, the user): "Asegura que la subida de cloudinary sea manejada en un servicio aparte reutilizable para cualquier componente que luego quiera subir archivos, no lo acoples". Server side was already a port (`PhotoUploadsPort` + one shared adapter). Client side was coupled to `PhotoUpload`: extracted to `lib/uploads` (service + `useSignedUpload` hook), commit 6f04ce8; T4 writer told to build the gallery picker on the hook.
- L9 (2026-11-12, the user): "ya esta mergeado 44, regenerala ahora". Rebased on origin/main (c340efa); the gallery migration is now `0015_professional_photo` (journal from main, regenerated); #44 reschedule test mock completed with listWeek/listPhotos. Gate after rebase: build/format/lint/typecheck ok, unit tests db 133 / api 370 / web 468 at TEST_SHIFT_DAYS 0 and 365, integration 32 + 109 on a fresh test DB.
- L10 (2026-11-12): bottom nav redesign: Agenda | Clientes | Mi página (perfil, fotos, link) | Ajustes (servicios, horarios); lucide icons (UsersIcon for Clientes, GlobeIcon for Mi página).

- L11 (2026-11-12): implemented required city/province in onboarding and profile editing, province-specific free-text suggestions, fixed Argentina, nullable migration and legacy map fallback. The municipalities dataset is imported only by agenda forms. Booking snapshots remain unchanged.
