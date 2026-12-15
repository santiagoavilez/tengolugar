import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createGalleryRouter } from "../gallery.router";

const mockService = vi.hoisted(() => ({
  list: vi.fn(),
  signUpload: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
}));
const mockAccountRepo = vi.hoisted(() => ({
  findContextByClerkUserId: vi.fn(),
}));

const uuid = "123e4567-e89b-42d3-a456-426614174000";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: vi.fn(() => mockAccountRepo),
}));
vi.mock("../gallery.repository", () => ({
  createGalleryRepository: vi.fn(() => ({})),
}));
vi.mock("../gallery.service", () => ({
  createGalleryService: vi.fn(() => mockService),
}));

const as = callerAs("gallery", createGalleryRouter());

describe("gallery router", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
  });

  it("delegates with the ids from context, never from input", async () => {
    const caller = as("user_1");
    await caller.list();
    await caller.signUpload();
    await caller.add({ publicId: "p", accountId: "evil" } as any);
    await caller.remove({ id: uuid });

    expect(mockService.list).toHaveBeenCalledWith("acc_1", "pro_1");
    expect(mockService.signUpload).toHaveBeenCalledWith("user_1");
    expect(mockService.add).toHaveBeenCalledWith(
      "user_1",
      "acc_1",
      "pro_1",
      "p",
      "pro",
    );
    expect(mockService.remove).toHaveBeenCalledWith(
      "user_1",
      "acc_1",
      "pro_1",
      uuid,
    );
  });

  it("rejects unauthenticated callers", async () => {
    await expect(as(null).list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("rejects every gallery change for the demo account", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    const caller = as("user_demo");
    await expect(caller.signUpload()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(caller.add({ publicId: "p" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(caller.remove({ id: uuid })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mockService.add).not.toHaveBeenCalled();
    expect(mockService.remove).not.toHaveBeenCalled();
  });
});
