# apps/nextjs

Web app (Next.js 15 App Router) and PWA for owners, barbers and, later, customers. Clerk, the tRPC client, a home page, sign-in, `/agenda` (onboarding and profile), offline page and PWA assets.

## Structure

```
src/
  env.ts                 # t3-env validation (skipped when CI is set or during lint)
  middleware.ts          # Clerk middleware, PRIVATE BY DEFAULT
  trpc/                  # query-client.ts, react.tsx (client provider), server.tsx (RSC helpers)
  app/
    layout.tsx           # ClerkProvider + tRPC provider + Toaster
    page.tsx             # public home ("Turnos" placeholder)
    sign-in/[[...sign-in]]/page.tsx
    agenda/              # signed-in barber area (private via middleware)
      page.tsx           # server shell, renders the container
      _components/       # agenda-container (data), onboarding-form + profile-summary (presentational)
    offline/page.tsx     # shown by the service worker when navigation fails
    api/trpc/[trpc]/route.ts
  test/setup.ts          # jsdom setup, next/navigation and Clerk mocks
public/manifest.json     # PWA manifest (start_url /agenda)
public/sw.js             # service worker: offline fallback ONLY
public/icons/            # placeholder icons
```

## Commands

```bash
pnpm --filter @acme/nextjs dev        # needs ../../.env (copy .env.example)
pnpm --filter @acme/nextjs build
pnpm --filter @acme/nextjs test
pnpm --filter @acme/nextjs typecheck
```

## Conventions

- Middleware is private by default: a new route is protected unless added to `isPublicRoute` in `src/middleware.ts`. TODO: the future public booking routes (customer-facing, no login) are added there, each one documented here.
- `/agenda`: the container (`agenda-container.tsx`) owns data (`account.me`, `account.onboard`) and passes props to presentational components. No account -> onboarding form (validated client-side with `OnboardSchema` from `@acme/db`; server errors such as a taken link are shown as-is); account -> profile summary. Follow this split for new screens.
- Read environment variables only through `~/env` (lint enforces it; `process.env` is allowed only in `env.ts`).
- Server data: prefetch in Server Components with `~/trpc/server`, consume in Client Components with `useTRPC`. Components stay presentational; data and logic belong to `packages/api`.
- UI primitives come from `@acme/ui`. UI copy is Spanish (Argentina); code and comments are English.
- The service worker only provides the offline fallback. Do not add data caching or push without an ADR.

## How to test

Vitest + jsdom + Testing Library (`src/**/*.test.{ts,tsx}`). Clerk and `next/navigation` are mocked globally in `src/test/setup.ts`; override per test. To test role DENIAL, override the `Protect` mock (the default passthrough renders children for everyone).

## Do NOT

- Import Fulbbo code, branding or copy.
- Add a route that bypasses `middleware.ts` authentication without listing it as public on purpose.
- Read `process.env` outside `src/env.ts`.
- Put business logic or Drizzle queries in the app.
- Add `as any` in production code.
