// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("deployment build configuration", () => {
  it("passes deployment IDs through Turbo and includes them in build cache keys", () => {
    const turbo = JSON.parse(
      readFileSync(new URL("../../../../turbo.json", import.meta.url), "utf8"),
    );
    expect(turbo.globalEnv).toEqual(
      expect.arrayContaining([
        "VERCEL_DEPLOYMENT_ID",
        "NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID",
      ]),
    );
  });
});
