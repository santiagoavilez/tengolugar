import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AgendaCopilotUsage, Professional } from "../../schema";
import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "../../testing/harness";

describe("agenda copilot usage cost (real migrations on Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("migration 0042 prices the rows recorded without a cost and keeps priced ones", async () => {
    const account = await seedAccount("cost-0042");
    const rows = await testDb()
      .insert(AgendaCopilotUsage)
      .values([
        {
          accountId: account.id,
          model: "m",
          promptTokens: 1000,
          cachedPromptTokens: 400,
          completionTokens: 100,
        },
        { accountId: account.id, model: "m" },
        {
          accountId: account.id,
          model: "m",
          promptTokens: 1000,
          completionTokens: 100,
          costUsd: 0.5,
        },
      ])
      .returning({ id: AgendaCopilotUsage.id });

    const migration = readFileSync(
      new URL(
        "../../../migrations/0042_copilot_usage_cost_backfill.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await testDb().execute(sql.raw(migration));

    const costs = await Promise.all(
      rows.map(async ({ id }) => {
        const [row] = await testDb()
          .select({ costUsd: AgendaCopilotUsage.costUsd })
          .from(AgendaCopilotUsage)
          .where(eq(AgendaCopilotUsage.id, id));
        return row?.costUsd;
      }),
    );
    // (600 * 0.10 + 400 * 0.01 + 100 * 0.50) / 1M
    expect(costs).toEqual([0.000114, 0, 0.5]);
  });

  it("deleting a professional keeps their spend in the table", async () => {
    const account = await seedAccount("cost-delete");
    const professional = await seedProfessional(account.id, "cost-delete");
    await testDb().insert(AgendaCopilotUsage).values({
      accountId: account.id,
      professionalId: professional.id,
      model: "m",
      costUsd: 0.25,
    });

    await testDb()
      .delete(Professional)
      .where(eq(Professional.id, professional.id));

    const usage = await testDb()
      .select({
        professionalId: AgendaCopilotUsage.professionalId,
        costUsd: AgendaCopilotUsage.costUsd,
      })
      .from(AgendaCopilotUsage);
    expect(usage).toEqual([{ professionalId: null, costUsd: 0.25 }]);
  });
});
