import { describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter, orgProcedure } from "../trpc";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));

// TEN-001: the shop gate is not wired to any procedure yet, so these cases pin
// its rejections before a shop slice starts depending on it.
const router = createTRPCRouter({
  staff: orgProcedure("manage_staff").query(({ ctx }) => ctx.auth.orgId),
  ownAgenda: orgProcedure("manage_own_agenda").query(
    ({ ctx }) => ctx.auth.orgId,
  ),
});
const createCaller = createCallerFactory(router);
const as = (auth: {
  userId: string | null;
  orgId?: string | null;
  orgRole?: string | null;
}) => createCaller({ auth, db: {} } as any);

describe("orgProcedure", () => {
  it("lets the owner of the active organization run an owner capability", async () => {
    await expect(
      as({ userId: "user_a", orgId: "org_a", orgRole: "org:admin" }).staff(),
    ).resolves.toBe("org_a");
  });

  it("lets a member run a member capability of their own organization", async () => {
    await expect(
      as({
        userId: "user_b",
        orgId: "org_a",
        orgRole: "org:member",
      }).ownAgenda(),
    ).resolves.toBe("org_a");
  });

  it("refuses an owner capability to a member (insufficient role)", async () => {
    await expect(
      as({ userId: "user_b", orgId: "org_a", orgRole: "org:member" }).staff(),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "No tenés permisos para realizar esta acción",
    });
  });

  it("refuses a removed member, whose session has no active organization", async () => {
    await expect(
      as({ userId: "user_b", orgId: null, orgRole: null }).ownAgenda(),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Se requiere un negocio activo",
    });
  });

  it("refuses an unknown or missing role inside an organization", async () => {
    for (const orgRole of ["org:billing", null]) {
      await expect(
        as({ userId: "user_b", orgId: "org_a", orgRole }).ownAgenda(),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("refuses a signed-out caller before looking at the organization", async () => {
    await expect(
      as({ userId: null, orgId: "org_a", orgRole: "org:admin" }).staff(),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
