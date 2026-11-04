import { execFileSync } from "node:child_process";

import { evaluatePrChanges } from "./evaluate-pr-changes";

// Base branch: first CLI arg, else the PR base provided by GitHub Actions.
const base = process.argv[2] ?? process.env.GITHUB_BASE_REF ?? "main";

const changed = execFileSync(
  "git",
  ["diff", "--name-only", `origin/${base}...HEAD`],
  { encoding: "utf8" },
)
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean);

const result = evaluatePrChanges(changed);

if (result.ok) {
  console.log(`pr-guard: OK (${changed.length} changed files).`);
  process.exit(0);
}

const lines = [
  "pr-guard: this PR changes production source but is incomplete.",
  ...(result.missing.includes("test")
    ? [
        "  - Missing a TEST change (**/*.test.ts(x), **/__tests__/**, **/e2e/**).",
      ]
    : []),
  ...(result.missing.includes("doc")
    ? [
        "  - Missing a DOCUMENTATION change (docs/**, a CLAUDE.md, a README.md, or odd/**).",
      ]
    : []),
  "Every feature merged via PR must be documented AND tested.",
];
console.error(lines.join("\n"));
process.exit(1);
