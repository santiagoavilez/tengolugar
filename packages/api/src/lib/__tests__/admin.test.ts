import { afterEach, describe, expect, it, vi } from "vitest";

import { isAdminUser } from "../admin";

describe("isAdminUser", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("matches the comma-separated ADMIN_USER_IDS, trimming spaces", () => {
    vi.stubEnv("ADMIN_USER_IDS", "user_a, user_b");
    expect(isAdminUser("user_a")).toBe(true);
    expect(isAdminUser("user_b")).toBe(true);
    expect(isAdminUser("user_c")).toBe(false);
  });

  it("lets nobody in while unset or empty", () => {
    vi.stubEnv("ADMIN_USER_IDS", "");
    expect(isAdminUser("")).toBe(false);
    expect(isAdminUser("user_a")).toBe(false);
  });
});
