# turno-barberia

Appointment scheduling for barbershops and similar small service businesses. Owners manage staff, services and availability, barbers manage their own agenda, customers book slots.

Stack: Next.js 15, React 19, tRPC 11, Drizzle + PostgreSQL (Supabase), Clerk, Turbo + pnpm, Vitest. See [CLAUDE.md](CLAUDE.md) and [docs/](docs/README.md).

## Setup

Requirements: Node >= 22.14 (`.nvmrc`), pnpm 10.6.3.

```bash
pnpm install
cp .env.example .env        # then fill in real values
pnpm dev:next               # http://localhost:3000
```

## Run locally

Everything runs against a local Postgres in Docker; Supabase is never touched.

Prerequisites: Docker, pnpm, and Clerk **development** keys in `.env` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`; Google login enabled in Clerk).

```bash
pnpm install
pnpm dev:local              # starts the dev DB, migrates it, runs Next
```

Open http://localhost:3000, click "Ingresar", sign in with Google and you land on `/agenda`: create your account (name, public link, time zone) and see your profile.

`dev:local` forces `POSTGRES_URL=postgres://postgres@localhost:5434/turno_barberia_dev`, which wins over whatever `.env` says. Data persists between runs (`pnpm db:dev:down` stops the container and keeps the volume). Reset the dev DB with `docker compose -f docker-compose.dev.yml down -v`.

Quality gate: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.

## Pending on the project owner (cannot be done from code)

- Decide the project name and buy the domain (blocks Clerk production).
- Create a Clerk application: Google login only, Organizations enabled, organization membership limit >= 9. Put the keys in `.env` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
- Create a Supabase project and set `POSTGRES_URL` (transaction pooler, port 6543). Enable `btree_gist` in Phase 1.
- Create the Vercel project and the GitHub repository, then add a branch ruleset requiring the CI checks (`quality`, `build`, `test`, `pr-guard`).

## Rule

Every feature merged via PR must be documented AND tested; the `pr-guard` CI job enforces it. See [CONTRIBUTING.md](CONTRIBUTING.md).

License: UNLICENSED (private).
