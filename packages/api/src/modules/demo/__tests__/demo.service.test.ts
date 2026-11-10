import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDemoService } from "../demo.service";

const NOW = new Date("2026-11-10T06:00:00Z");

const createTestService = (demoUserId: string | null) => {
  const repository = {
    replaceDemoAccount: vi.fn(),
    hasDemoAccount: vi.fn().mockResolvedValue(true),
  };
  const service = createDemoService({
    repository,
    demoUserId: () => demoUserId,
    createSignInToken: (userId: string) => Promise.resolve(`tkt_${userId}`),
    now: () => NOW,
  });
  return { service, repository };
};

describe("demo service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("reseeds the demo user's account from the current time", async () => {
    const { service, repository } = createTestService("user_demo");
    repository.replaceDemoAccount.mockResolvedValue({
      accountId: "a1",
      bookings: 40,
    });

    const result = await service.reset();

    expect(result).toEqual({ skipped: false, accountId: "a1", bookings: 40 });
    expect(repository.replaceDemoAccount).toHaveBeenCalledWith(
      "user_demo",
      expect.objectContaining({
        professional: expect.objectContaining({ slug: "demo" }),
      }),
    );
  });

  it("does nothing while the demo is off", async () => {
    const { service, repository } = createTestService(null);

    expect(await service.reset()).toEqual({ skipped: true });
    expect(repository.replaceDemoAccount).not.toHaveBeenCalled();
  });

  it("startSession signs in as the demo user", async () => {
    const { service } = createTestService("user_demo");

    expect(await service.startSession()).toEqual({ ticket: "tkt_user_demo" });
  });

  it("startSession is NOT_FOUND while the demo is off", async () => {
    const { service } = createTestService(null);

    await expect(service.startSession()).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "La demo no está disponible",
    });
  });

  it("startSession hides Clerk's own error behind a Spanish message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const service = createDemoService({
      repository: {
        replaceDemoAccount: vi.fn(),
        hasDemoAccount: vi.fn().mockResolvedValue(true),
      },
      demoUserId: () => "user_demo",
      createSignInToken: () => Promise.reject(new Error("Not Found")),
    });

    await expect(service.startSession()).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "No pudimos abrir la demo. Probá de nuevo en un momento.",
    });
  });

  it("startSession seeds the demo first when it was never seeded", async () => {
    const { service, repository } = createTestService("user_demo");
    repository.hasDemoAccount.mockResolvedValue(false);
    repository.replaceDemoAccount.mockResolvedValue({
      accountId: "a1",
      bookings: 1,
    });

    expect(await service.startSession()).toEqual({ ticket: "tkt_user_demo" });
    expect(repository.hasDemoAccount).toHaveBeenCalledWith("user_demo");
    expect(repository.replaceDemoAccount).toHaveBeenCalledWith(
      "user_demo",
      expect.anything(),
    );
  });

  it("startSession leaves an existing demo as visitors left it", async () => {
    const { service, repository } = createTestService("user_demo");

    await service.startSession();

    expect(repository.replaceDemoAccount).not.toHaveBeenCalled();
  });

  it("startSession hides a failed first seed behind the Spanish message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { service, repository } = createTestService("user_demo");
    repository.hasDemoAccount.mockResolvedValue(false);
    repository.replaceDemoAccount.mockRejectedValue(
      new Error('slug "demo" belongs to another user'),
    );

    await expect(service.startSession()).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "No pudimos abrir la demo. Probá de nuevo en un momento.",
    });
  });
});
