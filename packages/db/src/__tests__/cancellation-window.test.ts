import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { Account } from "../schema";
import { UpdateAccountSettingsSchema } from "../schemas";

describe("account cancellation window", () => {
  it("defaults to no limit and has a nonnegative database constraint", () => {
    const table = getTableConfig(Account);
    expect(
      table.columns.find((c) => c.name === "cancellationWindowHours"),
    ).toMatchObject({ notNull: true, default: 0 });
    expect(table.checks.map((c) => c.name)).toContain(
      "account_cancellation_window_nonnegative",
    );
  });

  it("accepts whole hours, including zero, without silently dropping the setting", () => {
    for (const cancellationWindowHours of [0, 1, 24, 32767]) {
      expect(
        UpdateAccountSettingsSchema.parse({ cancellationWindowHours }),
      ).toEqual({ cancellationWindowHours });
    }
  });

  it.each([-1, 1.5, 32768, "24", null])("refuses invalid hours %s", (hours) => {
    expect(
      UpdateAccountSettingsSchema.safeParse({ cancellationWindowHours: hours })
        .success,
    ).toBe(false);
  });
});
