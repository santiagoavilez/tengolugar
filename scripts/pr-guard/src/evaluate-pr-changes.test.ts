import { describe, expect, it } from "vitest";

import { evaluatePrChanges } from "./evaluate-pr-changes";

describe("evaluatePrChanges", () => {
  it("passes a docs-only PR", () => {
    const result = evaluatePrChanges(["docs/architecture.md", "README.md"]);
    expect(result).toEqual({ ok: true, missing: [] });
  });

  it("passes src + test + doc", () => {
    const result = evaluatePrChanges([
      "packages/api/src/modules/health/health.service.ts",
      "packages/api/src/modules/health/__tests__/health.service.test.ts",
      "packages/api/CLAUDE.md",
    ]);
    expect(result.ok).toBe(true);
  });

  it("fails src without a test", () => {
    const result = evaluatePrChanges([
      "apps/nextjs/src/app/page.tsx",
      "docs/architecture.md",
    ]);
    expect(result).toEqual({ ok: false, missing: ["test"] });
  });

  it("fails src without a doc", () => {
    const result = evaluatePrChanges([
      "packages/db/src/client.ts",
      "packages/db/src/__tests__/db.test.ts",
    ]);
    expect(result).toEqual({ ok: false, missing: ["doc"] });
  });

  it("fails src with neither test nor doc, naming both", () => {
    const result = evaluatePrChanges(["packages/ui/src/button.tsx"]);
    expect(result).toEqual({ ok: false, missing: ["test", "doc"] });
  });

  it("passes a test-only PR", () => {
    const result = evaluatePrChanges(["apps/nextjs/e2e/home.spec.ts"]);
    expect(result.ok).toBe(true);
  });

  it("passes a tooling-only PR", () => {
    const result = evaluatePrChanges([
      "tooling/eslint/base.js",
      ".github/workflows/ci.yml",
      "package.json",
    ]);
    expect(result.ok).toBe(true);
  });

  it("does not count a test file as source", () => {
    const result = evaluatePrChanges([
      "packages/api/src/auth/__tests__/capabilities.test.ts",
    ]);
    expect(result.ok).toBe(true);
  });

  it("normalizes Windows-style separators", () => {
    const result = evaluatePrChanges(["packages\\api\\src\\trpc.ts"]);
    expect(result).toEqual({ ok: false, missing: ["test", "doc"] });
  });
});
