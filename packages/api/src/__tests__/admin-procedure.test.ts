import { describe, expect, it, vi } from "vitest";

import {
  createAdminProcedure,
  createCallerFactory,
  createTRPCRouter,
} from "../trpc";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));

const isAdmin = (userId: string) => userId === "user_admin";
const router = createTRPCRouter({
  secret: createAdminProcedure(isAdmin).query(() => "ok"),
});
const createCaller = createCallerFactory(router);
const as = (userId: string | null) =>
  createCaller({ auth: { userId }, db: {} } as any);

describe("adminProcedure", () => {
  it("lets an admin through", async () => {
    await expect(as("user_admin").secret()).resolves.toBe("ok");
  });

  it("answers NOT_FOUND to a signed-in user who is not an admin", async () => {
    await expect(as("user_barber").secret()).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("answers UNAUTHORIZED when signed out", async () => {
    await expect(as(null).secret()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
