import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createPushRouter } from "../push.router";

const mockService = vi.hoisted(() => ({
  publicKey: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  notifyBarber: vi.fn(),
}));
const mockAccountRepo = vi.hoisted(() => ({
  findContextByClerkUserId: vi.fn(),
}));

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: vi.fn(() => mockAccountRepo),
}));
vi.mock("../push.repository", () => ({
  createPushRepository: vi.fn(() => ({})),
}));
vi.mock("../push.service", () => ({
  createPushService: vi.fn(() => mockService),
}));

const as = callerAs("push", createPushRouter());
const device = {
  endpoint: "https://fcm.googleapis.com/fcm/send/1",
  p256dh: "BNcR",
  auth: "tBHI",
};

describe("push router", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
  });

  it("delegates with the barber ids from context, never from input", async () => {
    mockService.publicKey.mockReturnValue("BPublic");
    const caller = as("user_1");

    expect(await caller.publicKey()).toBe("BPublic");
    await caller.subscribe({ ...device, accountId: "evil" });
    await caller.unsubscribe({ endpoint: device.endpoint });

    expect(mockService.subscribe).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      device,
    );
    expect(mockService.unsubscribe).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      device.endpoint,
    );
  });

  it("rejects a malformed subscription before the service", async () => {
    await expect(
      as("user_1").subscribe({ ...device, endpoint: "http://x" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.subscribe).not.toHaveBeenCalled();
  });

  it("requires a signed-in barber", async () => {
    await expect(as(null).publicKey()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("does not subscribe the demo barber's devices (visitors would get its pushes)", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );

    await expect(as("user_demo").subscribe(device)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mockService.subscribe).not.toHaveBeenCalled();
  });
});
