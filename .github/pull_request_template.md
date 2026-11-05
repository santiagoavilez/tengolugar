## What and why

<!-- What changes, and the reason for it. Link the issue or the odd/tasks document. -->

## Tests added

<!-- Which tests cover this change? (file paths). "None" is only valid for docs/tooling-only PRs. -->

- [ ] Tests added or updated:

## Docs updated

<!-- Which documentation file changed? (docs/**, a CLAUDE.md, a README.md, odd/**) -->

- [ ] Docs updated (file):

## Screenshots (UI changes)

<!-- Before / after for every visible change. Write "N/A" if there is no UI change. -->

## Checklist

- [ ] Local gate passes: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`
- [ ] Every table I added or touched carries `accountId` and every query is scoped by it
- [ ] No Fulbbo code or branding was imported or referenced
- [ ] The `pr-guard` CI job is green (source changes need tests AND docs)
