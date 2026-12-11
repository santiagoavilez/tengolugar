import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AgendaCopilotTrace } from "@acme/db";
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
});
