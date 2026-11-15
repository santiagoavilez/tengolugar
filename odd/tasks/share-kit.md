# Share kit

Objective: give the barber ready-made material to promote the booking link (ADR 0006, MVP "Share kit").
Branch: `feat/share-kit-poster` (slice 1). Delivery: one PR per slice into `main`. Test runner: `pnpm --filter @acme/nextjs test`.

## Specs

- S1. Printable poster with a QR code to the booking link. "Póster imprimible con QR al link de reservas": a screen in the panel (`/agenda/compartir`, Mi página > "Compartir") previews an A4 PNG with the barber's name, profile photo (initials without one), the QR and the readable link, and downloads it.
- S2. Image for WhatsApp status and Instagram (1080x1920), on the same screen and from the same generator.
- S3. The kit uses the profile photo. "Usemos la foto de perfil y dejamos el logo para más adelante": no logo upload, no new column, no migration.

## Tasks

- [x] T1 (S1, S3) inline. Poster route `agenda/compartir/poster` (`next/og` + `qrcode`), `share/` components, hub entry. RED: the three test files failed on the missing modules; GREEN: 7 tests. Rendered the real PNG (photo and initials) and looked at it.
- [x] T2 (S2) inline. Status image route `agenda/compartir/estado` and `share/status-image.tsx`; `compartir/share-image-response.ts` holds what both routes share and `share/share-item.tsx` draws each piece. RED: the route test failed on the missing modules and the page test on the missing preview; GREEN after. Rendered the real PNG (photo and initials) and opened the screen in the browser.

## Log

- L1 (2026-11-15) User: "Continuemos con el kit del barbero mandemosle guíame en el proceso".
- L2 (2026-11-15) User: "Usemos la foto de perfíl y dejamos el logo para más adelante." Then: "arranca con el slice del poster con QR".
- L3 (2026-11-15) Decisions: the poster is a private route handler under `/agenda` (Clerk middleware protects it; it calls `account.me`, so the tenant comes from the session), not a public `/{slug}/...` image, to avoid an unauthenticated image-rendering endpoint. A4 at 150 dpi (1240x1754). The QR encodes `appOrigin/{slug}`. The photo is requested as `f_jpg` because the renderer cannot decode WebP or AVIF.
- L4 (2026-11-15) Deferred: logo upload (S3); 300 dpi output.
- L5 (2026-11-15) User, after seeing screenshots: "Suma plus Jakarta sans Al poster antes de comitear". The poster loads Plus Jakarta Sans 500 and 800 (Latin subset, OFL) from `apps/nextjs/assets/fonts/`; `next/font` cannot feed the image renderer. Tried in the browser with the demo session: the hub row, the screen and the route work.
- L6 (2026-11-15) User: "Tira review de gentle-ai, quiero que el código sea prolijo y siga las convenciones del proyecto comitea la fuente en un commit aparte". Fonts moved to their own commit. The Gentle AI review of the feature commit stopped with `corrupted_or_unverifiable_authority` and delivered no findings (user chose to continue without reporting). Own convention pass, then user: "Dale hace todas las correcciones en un commit aparte". Refactor commit: `useOnboardedAccount()` replaces nine copies of the account query plus redirect, `lib/initials.ts` replaces three copies, `photoUrl({ format })` replaces rewriting the URL.
- L7 (2026-11-15) User: "Sigue con la imagen para estados". Decision: the status image carries no QR code, since whoever sees a status is already on the phone they would scan it with; it shows the link as text. Content sits inside the area the apps leave free of their own controls (280 px top and bottom).
