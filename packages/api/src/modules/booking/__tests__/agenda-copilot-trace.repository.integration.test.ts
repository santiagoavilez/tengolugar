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
});
