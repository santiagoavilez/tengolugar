// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readJson = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

describe("deployment build configuration", () => {
  it("keys only the Next.js build on the deployment IDs, so other tasks keep their cache across deploys", () => {
    const root = readJson("../../../../turbo.json");
    const web = readJson("../../turbo.json");
    const ids = ["VERCEL_DEPLOYMENT_ID", "NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID"];
    expect(web.tasks.build.env).toEqual(expect.arrayContaining(ids));
    for (const id of ids) expect(root.globalEnv).not.toContain(id);
  });
});
