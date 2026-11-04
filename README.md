# barber-scheduler

Appointment scheduling for barbershops and similar small service businesses (working name; the product name is undecided). Owners manage staff, services and availability, barbers manage their own agenda, customers book slots.

Stack: Next.js 15, React 19, tRPC 11, Drizzle + PostgreSQL (Supabase), Clerk, Turbo + pnpm, Vitest. See [CLAUDE.md](CLAUDE.md) and [docs/](docs/README.md).

## Setup

Requirements: Node >= 22.14 (`.nvmrc`), pnpm 10.6.3.

```bash
pnpm install
cp .env.example .env        # then fill in real values
pnpm dev:next               # http://localhost:3000
```

Quality gate: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.

## Pending on the project owner (cannot be done from code)

- Decide the project name and buy the domain (blocks Clerk production).
- Create a Clerk application: Google login only, Organizations enabled, organization membership limit >= 9. Put the keys in `.env` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
- Create a Supabase project and set `POSTGRES_URL` (transaction pooler, port 6543). Enable `btree_gist` in Phase 1.
- Create the Vercel project and the GitHub repository, then add a branch ruleset requiring the CI checks (`quality`, `build`, `test`, `pr-guard`).

## Rule

Every feature merged via PR must be documented AND tested; the `pr-guard` CI job enforces it. See [CONTRIBUTING.md](CONTRIBUTING.md).

License: UNLICENSED (private).
