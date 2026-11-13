# Panel help (Ayuda)

Objective: a help page in the barber's panel. Branch `feat/panel-help` from `main`. Delivery: one PR. Test runner: Vitest (`pnpm test`).

## Specs

- **S1** "Ayuda en el panel: cómo compartir el link, activar avisos e instalar la app." A private page `/agenda/ayuda` with three sections, in neutral Argentine Spanish, short steps:
  1. **Compartir tu link**: the barber's own public link (from `account.me`, same host logic as `PublicLinkActions`/`linkHost`) with a copy button reusing the existing copy behavior, and where to put it (WhatsApp status, Instagram bio, sending it to clients).
  2. **Activar avisos**: what the notices are (new and cancelled bookings), a link to `/agenda/notificaciones` where they are turned on, and that on iPhone they need the app installed first.
  3. **Instalar la app**: Android/Chrome ("⋮" > "Agregar a pantalla principal" / "Instalar app") and iPhone/Safari ("Compartir" > "Agregar a inicio").
- **S2** Entry point: a "Ayuda" row in the Ajustes hub (`settings-sections.ts`, one config entry, same pattern as the other rows); the page keeps the Ajustes tab active and has the same back/header pattern as the other Ajustes sub-pages.
- **S3** No API or schema change. Copy only through components; no new dependency. One component per file; container/presentational split where data is read.
- **S4** Tests: the hub shows the row and links to `/agenda/ayuda`; the page renders the three sections, the barber's link, and the copy button copies it; the notices section links to `/agenda/notificaciones`.
- **S5** Docs: the parent updates `apps/nextjs/CLAUDE.md`.

## Tasks

| ID | Specs | Route | Status | Commit |
| -- | ----- | ----- | ------ | ------ |
| T1 | S1-S4 | delegated (Codex, gpt-6.1-sol), parallel with `client-record` | implemented; parent verification pending | |
| T2 | gate + docs + commit | parent | done | see git log |

## Log

- L1 (2026-11-13, user): "Y también delegale / Ayuda en el panel: cómo compartir el link, activar avisos e instalar la app."
- L2 (2026-11-13, parent): placed under Ajustes as a sub-page (`/agenda/ayuda`); no top-bar icon. Codex cannot run pnpm/node or git here, so the parent runs every check and commits.
- L3 (2026-11-13, Codex): implemented T1 (S1-S4): private help route, account-backed container and presentational guides, shared public-link host/copy behavior, and one Ayuda settings entry. Wrote `help-page.test.tsx` and updated `settings-hub.test.tsx` before production code; tests cover guides, links, copying and failure, account loading/error/redirect, back navigation and the active Ajustes tab. `AgendaNav` already accepts `current="ajustes"`, so it is unchanged. No pnpm, Node, Git, tests, formatters or generators were run; parent verification, S5 documentation and commit remain T2.
