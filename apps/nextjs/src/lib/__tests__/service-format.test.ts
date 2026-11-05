import { describe, expect, it } from "vitest";

import { formatDuration, formatPrice } from "../service-format";

// Intl uses a non-breaking space between the symbol and the amount.
const plain = (value: string) => value.replace(/\s/g, " ");

describe("formatDuration", () => {
  it.each([
    [15, "15 min"],
    [45, "45 min"],
    [60, "1 h"],
    [90, "1 h 30 min"],
    [120, "2 h"],
    [1440, "24 h"],
  ])("%i minutes -> %s", (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe("formatPrice", () => {
  it("formats whole pesos with es-AR separators and no decimals", () => {
    expect(plain(formatPrice(8000))).toBe("$ 8.000");
    expect(plain(formatPrice(1250000))).toBe("$ 1.250.000");
  });

  it("formats a free service", () => {
    expect(plain(formatPrice(0))).toBe("$ 0");
  });
});
