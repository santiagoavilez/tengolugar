import { describe, expect, it } from "vitest";

import { LOCK_TIMEOUT_MS, STATEMENT_TIMEOUT_MS } from "../timeouts";

describe("db package", () => {
  it("keeps the lock timeout strictly under the statement timeout", () => {
    expect(LOCK_TIMEOUT_MS).toBeLessThan(STATEMENT_TIMEOUT_MS);
  });
});
