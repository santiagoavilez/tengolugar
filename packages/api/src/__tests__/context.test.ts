import { describe, expect, it, vi } from "vitest";

import { createTRPCClerkContext } from "../trpc";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: vi.fn(() => Promise.resolve({ userId: null })),
}));

// If this wiring broke, every visitor would share the `<rule>:unknown` counter
// and the per-IP limits would lock everyone out together.
describe("createTRPCClerkContext", () => {
  it("puts the request's forwarded address in ctx.ip", async () => {
    const ctx = await createTRPCClerkContext(
      new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }),
    );

    expect(ctx.ip).toBe("1.2.3.4");
  });

  it("has no ip when called without a request (server-side callers)", async () => {
    expect((await createTRPCClerkContext()).ip).toBeNull();
  });
});
