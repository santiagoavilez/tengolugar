# packages/ui

Shared UI primitives: shadcn/ui (new-york style, Radix) on Tailwind. Consumed by `apps/nextjs`.

## Structure

```
src/index.ts        # `cn` helper + barrel of components
src/<component>.tsx # button, card, input, label, dialog, toast (sonner), badge, skeleton, separator
components.json     # shadcn config (aliases point to src/)
unused.css          # required by shadcn's config; real theme tokens live in apps/nextjs/src/app/globals.css
```

Theme tokens (`--primary`, `--background`, ...) are defined by the consuming app; the Tailwind preset is `tooling/tailwind/web.ts`.

## Commands

```bash
pnpm ui-add                         # from the repo root: add a shadcn component, then prettier
pnpm --filter @acme/ui typecheck
pnpm --filter @acme/ui lint
```

## Conventions

- Add components with the shadcn CLI (`pnpm ui-add`), then register the export in `src/index.ts` and in `package.json` `exports`.
- Components are presentational: no data fetching, no tRPC, no Clerk.
- Compose class names with `cn` from `@acme/ui`. Keep Tailwind class order to Prettier's plugin.
- Only add a Radix dependency when its component is actually added.

## How to test

No unit tests here yet. Behavior of composed components is tested where they are used (`apps/nextjs`). When a primitive gains logic, add a Vitest + Testing Library test next to it.

## Do NOT

- Import from `apps/*` or `packages/api`.
- Add domain-specific components here (a `BookingCard` belongs to the app).
- Hand-edit generated shadcn components for product-specific behavior; wrap them in the app instead.
- Bring Fulbbo branding (logo, colors, product copy) (ADR 0005).
