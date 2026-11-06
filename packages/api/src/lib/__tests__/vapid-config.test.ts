import { describe, expect, it, vi } from "vitest";

import { vapidKeysFromEnv } from "../vapid-config";

const FULL = {
  VAPID_PUBLIC_KEY: "BPublic",
  VAPID_PRIVATE_KEY: "private",
  VAPID_SUBJECT: "mailto:soporte@example.com",
};

describe("vapidKeysFromEnv", () => {
  it("returns the keys when all three are set", () => {
    const warn = vi.fn();
    expect(vapidKeysFromEnv(FULL, warn)).toEqual({
      publicKey: "BPublic",
      privateKey: "private",
      subject: "mailto:soporte@example.com",
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it("is off, silently, when none is set", () => {
    const warn = vi.fn();
    expect(vapidKeysFromEnv({}, warn)).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("is off and names what is missing when only some are set", () => {
    const warn = vi.fn();
    expect(
      vapidKeysFromEnv({ ...FULL, VAPID_SUBJECT: undefined }, warn),
    ).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      "push is off: VAPID_SUBJECT is missing (set all three VAPID variables or none)",
    );
  });
});
