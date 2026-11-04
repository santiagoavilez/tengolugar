export type MissingKind = "test" | "doc";

export interface PrEvaluation {
  ok: boolean;
  missing: MissingKind[];
}

const normalize = (file: string) => file.replaceAll("\\", "/");

const isTestFile = (file: string) =>
  /\.test\.tsx?$/.test(file) ||
  /(^|\/)__tests__\//.test(file) ||
  /(^|\/)e2e\//.test(file);

const isDocFile = (file: string) =>
  file.startsWith("docs/") ||
  file.startsWith("odd/") ||
  file === "CLAUDE.md" ||
  file === "README.md" ||
  file.endsWith("/CLAUDE.md") ||
  file.endsWith("/README.md");

// Non-test source under `apps/*/src/**` or `packages/*/src/**`.
const isSourceFile = (file: string) =>
  /^(apps|packages)\/[^/]+\/src\//.test(file) && !isTestFile(file);

/**
 * PR rule: a change to production source must ship with at least one test
 * change AND at least one documentation change. Anything else (docs-only,
 * test-only, tooling-only) passes.
 */
export const evaluatePrChanges = (changedFiles: string[]): PrEvaluation => {
  const files = changedFiles.map(normalize);

  if (!files.some(isSourceFile)) return { ok: true, missing: [] };

  const missing: MissingKind[] = [];
  if (!files.some(isTestFile)) missing.push("test");
  if (!files.some(isDocFile)) missing.push("doc");

  return { ok: missing.length === 0, missing };
};
