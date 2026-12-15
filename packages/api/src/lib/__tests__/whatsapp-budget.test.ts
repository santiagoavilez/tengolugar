import { describe, expect, it, vi } from "vitest";

import { createWhatsAppBudget, utcMonth } from "../whatsapp-budget";

const at = new Date("2026-12-31T23:30:00Z");

describe("utcMonth", () => {
  it("is the UTC calendar month around the instant", () => {
    expect(utcMonth(at)).toEqual({
      from: new Date("2026-12-01T00:00:00Z"),
      to: new Date("2027-01-01T00:00:00Z"),
    });
  });
});

describe("createWhatsAppBudget", () => {
  it.each([
    ["basico", 79, true],
    ["basico", 80, false],
    ["pro", 199, true],
    ["pro", 200, false],
  ] as const)(
    "%s with %i messages sent this month has room: %s",
    async (plan, sent, room) => {
      const countSent = vi.fn().mockResolvedValue(sent);
      expect(await createWhatsAppBudget(countSent)("acc_1", plan, at)).toBe(
        room,
      );
      expect(countSent).toHaveBeenCalledWith(
        "acc_1",
        new Date("2026-12-01T00:00:00Z"),
        new Date("2027-01-01T00:00:00Z"),
      );
    },
  );

  it("never has room on Free, without reading the count", async () => {
    const countSent = vi.fn();
    expect(await createWhatsAppBudget(countSent)("acc_1", "free", at)).toBe(
      false,
    );
    expect(countSent).not.toHaveBeenCalled();
  });
});
