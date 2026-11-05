import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";

import { profileOrNull } from "../profile-or-null";

describe("profileOrNull", () => {
  it("returns the profile when the load succeeds", async () => {
    await expect(
      profileOrNull(() => Promise.resolve({ name: "A" })),
    ).resolves.toEqual({ name: "A" });
  });

  it.each(["NOT_FOUND", "BAD_REQUEST"] as const)(
    "maps %s to null (the page answers 404)",
    async (code) => {
      await expect(
        profileOrNull(() => Promise.reject(new TRPCError({ code }))),
      ).resolves.toBeNull();
    },
  );

  it("rethrows anything else", async () => {
    const boom = new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    await expect(profileOrNull(() => Promise.reject(boom))).rejects.toBe(boom);
    const plain = new Error("db down");
    await expect(profileOrNull(() => Promise.reject(plain))).rejects.toBe(
      plain,
    );
  });
});
