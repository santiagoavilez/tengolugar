# tooling

Shared configuration packages used by every workspace. All are private `@acme/*` packages.

## Structure

```
eslint/      # @acme/eslint-config: base.js (typescript-eslint strict-ish + turbo + import), react.js, nextjs.js
prettier/    # @acme/prettier-config: import sorting + Tailwind class sorting
tailwind/    # @acme/tailwind-config: web.ts preset (shadcn tokens, animate plugin)
typescript/  # @acme/tsconfig: base.json, internal-package.json (declaration-only emit for packages)
github/setup # composite Action: pnpm + Node (from .nvmrc) + install. Used by every CI job
```

## Commands

```bash
pnpm lint:ws      # sherif: workspace dependency consistency (also runs on postinstall)
pnpm format:fix   # applies the Prettier config everywhere
```

## Conventions

- Dependency versions are deliberately aligned with the Fulbbo-derived base; do not upgrade a tool casually. `eslint-plugin-react-hooks` (6.0.0) and `eslint-plugin-turbo` (2.5.2) are pinned exactly because newer releases change their config shape and break `typecheck`/`lint`.
- Rule changes are repo-wide: explain them in the PR and in `docs/`.
- A new workspace extends `@acme/tsconfig/base.json` (apps) or `internal-package.json` (packages) and its own `eslint.config.js` spreads `@acme/eslint-config/base`.
- `restrictEnvAccess` (apps only) forces `process.env` access through `~/env`.

## How to test

These packages have no tests; their check is the repo gate: `pnpm format && pnpm lint && pnpm typecheck`. A config change must leave all three green across every workspace.

## Do NOT

- Add Fulbbo-specific rules, paths or hexagon restrictions from its bot module.
- Loosen a lint rule to make a failing PR pass; fix the code.
- Bump pinned plugin versions without running the full gate.
- Re-introduce `@clerk/backend` as a dependency here (not needed).
