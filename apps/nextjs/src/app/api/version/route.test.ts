// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

const config = vi.hoisted<{ VERCEL_DEPLOYMENT_ID: string | undefined }>(() => ({
  VERCEL_DEPLOYMENT_ID: "dpl_current",
}));
vi.mock("~/env", () => ({ env: config }));

describe("GET /api/version", () => {
  afterEach(() => {
    config.VERCEL_DEPLOYMENT_ID = "dpl_current";
  });

  it("returns the deployment ID without allowing caches to retain it", async () => {
    const response = GET();
    expect(await response.json()).toEqual({ v: "dpl_current" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns null outside a Vercel deployment", async () => {
    config.VERCEL_DEPLOYMENT_ID = undefined;
    expect(await GET().json()).toEqual({ v: null });
  });
});
