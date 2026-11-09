import { describe, expect, it, vi } from "vitest";

import { isCronAuthorized } from "../cron-auth";

describe("isCronAuthorized", () => {
  it("accepts only the exact bearer secret", () => {
    const warn = vi.fn();
    expect(isCronAuthorized("Bearer s3cret", "s3cret", warn)).toBe(true);
    expect(isCronAuthorized("Bearer wrong!", "s3cret", warn)).toBe(false);
    expect(isCronAuthorized("Bearer s3cre", "s3cret", warn)).toBe(false);
    expect(isCronAuthorized("s3cret", "s3cret", warn)).toBe(false);
    expect(isCronAuthorized(null, "s3cret", warn)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("refuses everything and logs it when no secret is configured", () => {
    const warn = vi.fn();
    expect(isCronAuthorized("Bearer ", "", warn)).toBe(false);
    expect(isCronAuthorized("Bearer undefined", undefined, warn)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      "cron: CRON_SECRET is not set, refusing the call (nothing is sent)",
    );
  });
});
