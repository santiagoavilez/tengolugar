import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AgendaCopilotTrace, AgendaCopilotUsage } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createAgendaCopilotTraceRepository } from "../agenda-copilot-trace.repository";

const repo = () =>
  createAgendaCopilotTraceRepository(
    testDb() as unknown as Parameters<
      typeof createAgendaCopilotTraceRepository
    >[0],
  );

describe("agenda copilot trace repository", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("stores the masked trace under the usage id and its account", async () => {
    const { id: accountId } = await seedAccount();
    const entry = {
      id: crypto.randomUUID(),
      accountId,
      prompt: "Agendame a Cliente_abc123 mañana a las 15",
      calls: [{ name: "propose_appointment", arguments: null }],
      promptVersion: "0123456789ab",
    };

    await repo().record(entry);

    expect(await testDb().select().from(AgendaCopilotTrace)).toEqual([
      { ...entry, createdAt: expect.any(Date) },
    ]);
  });

  it("deletes traces created before the cutoff, of every account", async () => {
    const { id: a } = await seedAccount("a");
    const { id: b } = await seedAccount("b");
    const trace = (accountId: string, createdAt: Date) => ({
      id: crypto.randomUUID(),
      accountId,
      prompt: "agenda",
      calls: [],
      promptVersion: "0123456789ab",
      createdAt,
    });
    const cutoff = new Date("2026-03-01T00:00:00Z");
    const kept = trace(a, cutoff);
    await testDb()
      .insert(AgendaCopilotTrace)
      .values([
        trace(a, new Date("2026-02-28T23:59:59Z")),
        trace(b, new Date("2026-01-01T00:00:00Z")),
        kept,
      ]);

    expect(await repo().deleteBefore(cutoff)).toBe(2);
    expect(
      (await testDb().select().from(AgendaCopilotTrace)).map(({ id }) => id),
    ).toEqual([kept.id]);
  });

  it("lists unresolved and discarded traces since a date, oldest first", async () => {
    const { id: a } = await seedAccount("a");
    const { id: b } = await seedAccount("b");
    const since = new Date("2026-03-01T00:00:00Z");
    const call = async (
      accountId: string,
      createdAt: Date,
      usage: Partial<typeof AgendaCopilotUsage.$inferInsert> | null,
    ) => {
      const id = crypto.randomUUID();
      if (usage)
        await testDb()
          .insert(AgendaCopilotUsage)
          .values({ id, accountId, model: "test-model", ...usage });
      await testDb()
        .insert(AgendaCopilotTrace)
        .values({
          id,
          accountId,
          prompt: `prompt ${id}`,
          calls: [],
          promptVersion: "0123456789ab",
          createdAt,
        });
      return id;
    };
    const day = (n: number) => new Date(Date.UTC(2026, 2, n));

    const failed = await call(a, day(5), { outcome: "failed" });
    const clarify = await call(b, day(2), { outcome: "clarify" });
    const offTopic = await call(a, day(3), { outcome: "off_topic" });
    const cancelled = await call(b, day(4), {
      outcome: "proposal",
      resolution: "cancelled",
    });
    const replaced = await call(a, day(6), {
      outcome: "day_log",
      resolution: "replaced",
    });
    const edited = await call(b, day(7), {
      outcome: "day_log",
      resolution: "edited",
    });
    await call(a, day(8), { outcome: "proposal", resolution: "confirmed" });
    await call(a, day(9), { outcome: "proposal" });
    await call(a, day(10), { outcome: "schedule" });
    await call(a, day(11), null);
    await call(a, new Date("2026-02-28T23:59:59Z"), { outcome: "failed" });

    const rows = await repo().listForReview(since);

    expect(rows.map(({ id }) => id)).toEqual([
      clarify,
      offTopic,
      cancelled,
      failed,
      replaced,
      edited,
    ]);
    expect(rows[0]).toEqual({
      id: clarify,
      prompt: `prompt ${clarify}`,
      calls: [],
      promptVersion: "0123456789ab",
      createdAt: day(2),
      outcome: "clarify",
      resolution: null,
    });
  });
});
