import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createClientsRouter } from "../clients.router";

const service = vi.hoisted(() => ({ record: vi.fn(), saveNote: vi.fn() }));
const account = vi.hoisted(() => ({ findContextByClerkUserId: vi.fn() }));
vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: () => account,
}));
vi.mock("../../booking/booking.router", () => ({ clientRecords: {} }));
vi.mock("../clients.repository", () => ({
  createClientsRepository: () => ({}),
}));
vi.mock("../clients.service", () => ({ createClientsService: () => service }));
const as = callerAs("clients", createClientsRouter());

describe("clients router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    account.findContextByClerkUserId.mockResolvedValue(professionalContext);
  });

  it("uses only context ownership for reads and writes", async () => {
    const caller = as("user_1");
    await caller.record({
      clientKey: "name:ana",
      accountId: "evil",
      professionalId: "evil",
    });
    await caller.saveNote({
      clientKey: "name:ana",
      note: "",
      accountId: "evil",
      professionalId: "evil",
    });
    expect(service.record).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "name:ana",
      "user_1",
    );
    expect(service.saveNote).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      { clientKey: "name:ana", note: "" },
      "user_1",
    );
  });

  it("rejects oversized notes before the service and requires authentication", async () => {
    await expect(
      as("user_1").saveNote({ clientKey: "name:ana", note: "x".repeat(1001) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      as(null).record({ clientKey: "name:ana" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(service.saveNote).not.toHaveBeenCalled();
  });

  it("allows agenda notes in the demo", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    try {
      await as("user_demo").saveNote({ clientKey: "name:ana", note: "Tijera" });
      expect(service.saveNote).toHaveBeenCalledWith(
        "acc_1",
        "pro_1",
        { clientKey: "name:ana", note: "Tijera" },
        "user_demo",
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
