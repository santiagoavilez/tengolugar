import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { Booking } from "./booking";
import { ScheduleException } from "./schedule";

describe("reminder and availability indexes", () => {
  it("indexes schedule exceptions by professional and start", () => {
    const index = getTableConfig(ScheduleException).indexes.find(
      (entry) =>
        entry.config.name === "schedule_exception_professional_starts_idx",
    );
    expect(index?.config.method).toBe("btree");
    expect(index?.config.columns).toEqual([
      expect.objectContaining({ name: "professionalId" }),
      expect.objectContaining({ name: "startsAt" }),
    ]);
  });

  it("indexes booking starts without a professional prefix for the cross-account cron", () => {
    const index = getTableConfig(Booking).indexes.find(
      (entry) => entry.config.name === "booking_starts_idx",
    );
    expect(index?.config.method).toBe("btree");
    expect(index?.config.columns).toEqual([
      expect.objectContaining({ name: "startsAt" }),
    ]);
  });
});
