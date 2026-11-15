import { describe, expect, it } from "vitest";

import { initials } from "../initials";

describe("initials", () => {
  it("takes the first letter of the first two words, in capitals", () => {
    expect(initials("juan pérez barbería")).toBe("JP");
    expect(initials("Nico")).toBe("N");
  });

  it("ignores extra spaces and an empty name", () => {
    expect(initials("  Juan   Pérez ")).toBe("JP");
    expect(initials("")).toBe("");
  });
});
