# Landing polish (impeccable critique → audit → polish → animate)

Objective: make the tengolugar.com landing look authored for barbers, not template-made, and add motion. Branch `feat/landing-polish` from `main` (PR #76 merged). Runner: Vitest (`pnpm --filter @acme/nextjs test`).

## Specs

- S1 (L1): "Métele a la landing mientras espero la aprobación, busca e instala impecable primero en el proyecto, usa impecable init, luego critique, luego audit y al final polish. Luego añade las animaciones"
- S2 (L3): "Apply all findings including moving the demo higher and redesigning the hero". Findings from the critique:
  - P1 generic SaaS visuals: remove eyebrows; replace the tilted-phones hero with a product-specific composition (the barber's day as slots).
  - P1 boxed-everything: un-box "Cómo funciona" and "Quién está detrás"; filled surfaces only for "Tus clientes son tuyos" and pricing; one consistent pain-card treatment; the 4th pain gets its own visual.
  - P1 CTA path: demo right after the pains; one label per destination; closing trial CTA; the trial lands on a sign-in that reads as starting the trial.
  - P2 "Hacé la cuenta" as a calculator with the barber's own numbers.
  - P2 hide "Quedan N lugares" while no spot is taken.
  - Audit: 44px tap targets (nav, footer, FAQ, CTAs), image `sizes`, hard-coded hero colors to tokens, themed browser surfaces (selection, focus).
- S3 (from the user's earlier request): "efecto de scroll con super posición en las tarjetas de las capturas y efectos de entrada", respecting `prefers-reduced-motion`, CSS only (no new dependency).
- Copy rules stay (PRODUCT.md): voseo, nothing invented, no competitors, WhatsApp only behind `WHATSAPP_BOOKING_CODE`.

## Tasks

- T1 S1 init: PRODUCT.md written (approved). inline. done.
- T2 S1 critique + audit: reports delivered in chat. inline. done.
- T3 S2 polish/redesign. inline. done (tests green; rendered check pending).
- T4 S3 animations (hero sequence, stacked pain cards). inline. done (CSS only; rendered check pending).

## Log

- L1 2026-11-18 user request (S1).
- L2 2026-11-18 impeccable installed in `.claude/skills/impeccable`; its launcher binary is not run (Snyk "Critical Risk", downloads a binary), the skill's markdown references are used directly.
- L3 2026-11-18 user: "Apply all findings including moving the demo higher and redesigning the hero".
- L4 2026-11-18 user: "Abre la pr a main porque 76 ya la mergie"; "No corras el full gate. Solo corre los checkeos de front, esto no toco nada del back". Web checks: format, typecheck, lint (0 errors), `TZ=UTC TEST_SHIFT_DAYS=365` tests 660/660. Tests were written right after the code, not RED first. The rendered page (mobile and desktop, motion, reduced motion) was not looked at: the dev server had been stopped for low memory.
