# Agenda + Ajustes navigation with a sticky push button

Objective: replace the 4-tab agenda bar with Agenda + Ajustes (grouped settings that can grow) and make push notices always visible.
Branch: feat/visual-tokens. Delivery: work-unit commits, push/PR are the user's call. Runner: vitest (apps/nextjs), Playwright e2e.

## Specs

- S1: "Vamos con esta estructura, agenda+ajustes con secciones agrupadas". Bottom bar: Agenda and Ajustes only. Ajustes is a grouped list (profile row on top; "Tu negocio": Servicios, Horarios y días libres; "Cuenta": Cerrar sesión), each row opens its screen with a way back to Ajustes. Existing URLs (/agenda/servicios, /agenda/horarios, /agenda/perfil) keep working.
- S2: "Debería haber un botón sticky como en fulbbo que active las notificaciones push y muestre el estado activado/desactivado." Always visible on the agenda screens; one tap enables when off; shows on/off state; other states (needs install, blocked, error) explain what to do.
- S3 (follow-up, not in this feature): "en un futuro dejar incluso una página de notificaciones para que esté el historial de las notificaciones, si alguien cancelo, reservo, etc. ... en fulbbo tengo las notificaciones resueltas, puedes reusar eso y mejorarlo para este dominio".

## Tasks

- [x] T1 [S1] inline — Ajustes hub + 2-tab bar + back header on sub-screens; update tests/e2e. Commit 9dda926.
- [x] T2 [S2] inline — Agenda top bar with sticky push button + status sheet; tests. Commit 4712097.
- [ ] T3 [S3] follow-up — notifications history page, reusing Fulbbo's notifications module.

## Log

- L1 (2026-11-06, user): "Las notificaciones push son súper importantes, en avisos de este celular queda muy escondido. Debería haber un botón sticky como en fulbbo que active las notificaciones push y muestre el estado activado/desactivado. Vamos con esta estructura, agenda+ajustes con secciones agrupadas pero con el botón de notificaciones sticky, además en un futuro dejar incluso una página de notificaciones para que esté el historial de las notificaciones, si alguien cancelo, reservo, etc. Eso para follow up, en fulbbo tengo las notificaciones resueltas, puedes reusar eso y mejorarlo para este dominio"
- L2: decision — keep the current sub-screen URLs (no redirects, no broken links in sent push notices); Ajustes is the active tab on them.
- L3: verified — unit 281/281, e2e 21/21, lint/typecheck/format clean. Push settings moved out of Perfil into the button's sheet; global top bar hidden under /agenda (sign-out lives in Ajustes, or the top bar before onboarding).
