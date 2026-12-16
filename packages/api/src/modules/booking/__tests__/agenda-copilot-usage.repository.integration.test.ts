import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AgendaCopilotUsage } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createAgendaCopilotUsageRepository } from "../agenda-copilot-usage.repository";

const repo = () =>
  createAgendaCopilotUsageRepository(
    testDb() as unknown as Parameters<
      typeof createAgendaCopilotUsageRepository
    >[0],
  );

const start = new Date("2026-03-01T00:00:00Z");
const end = new Date("2026-04-01T00:00:00Z");
const usage = {
  model: "test-model",
  promptTokens: 100,
  cachedPromptTokens: 75,
  completionTokens: 10,
  createdAt: start,
};

// One million output tokens at the default 0.50 USD per million.
const unpriced = {
  promptTokens: 0,
  cachedPromptTokens: 0,
  completionTokens: 1_000_000,
  costUsd: null,
};

describe("agenda copilot usage repository", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("stores only model metrics with the owning account and a timestamp", async () => {
    const { id } = await seedAccount();
    const professional = await seedProfessional(id);
    const metrics = {
      model: usage.model,
      promptTokens: usage.promptTokens,
      cachedPromptTokens: usage.cachedPromptTokens,
      completionTokens: usage.completionTokens,
      costUsd: 0.00001325,
      outcome: "schedule" as const,
    };

    await repo().record({
      ...metrics,
      accountId: id,
      professionalId: professional.id,
    });

    const rows = await testDb().select().from(AgendaCopilotUsage);
    expect(rows).toEqual([
      {
        id: expect.any(String),
        accountId: id,
        professionalId: professional.id,
        ...metrics,
        resolution: null,
        // The database default: only a writer that returns usageId sets it.
        tracked: false,
        createdAt: expect.any(Date),
      },
    ]);
  });

  it("counts calls in the requested accounts and UTC month without double-counting cache hits", async () => {
    const a = await seedAccount("ana");
    const b = await seedAccount("beto");
    const c = await seedAccount("cami");
    const { record, listMonthlyUsage } = repo();
    await record({
      ...usage,
      accountId: a.id,
      outcome: "schedule",
      costUsd: 0.0002,
    });
    await record({
      ...usage,
      accountId: a.id,
      outcome: "off_topic",
      costUsd: 0.0001,
      createdAt: new Date(end.getTime() - 1),
      promptTokens: null,
      cachedPromptTokens: null,
      completionTokens: 15,
    });
    await record({
      ...usage,
      accountId: b.id,
      outcome: "clarify",
      promptTokens: null,
      cachedPromptTokens: null,
      completionTokens: null,
    });
    await record({ ...usage, accountId: c.id });
    await record({ ...usage, accountId: a.id, createdAt: end });
    await record({
      ...usage,
      accountId: a.id,
      createdAt: new Date(start.getTime() - 1),
    });

    const rows = await listMonthlyUsage([a.id, b.id], start, end);

    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        {
          accountId: a.id,
          calls: 2,
          unresolved: 1,
          tokens: 125,
          costUsd: expect.closeTo(0.0003, 10),
          cards: 0,
          discarded: 0,
        },
        {
          accountId: b.id,
          calls: 1,
          unresolved: 1,
          tokens: 0,
          costUsd: 0,
          cards: 0,
          discarded: 0,
        },
      ]),
    );
    expect(await listMonthlyUsage([], start, end)).toEqual([]);
  });

  it("counts and prices one professional's calls in [from, to), within its account", async () => {
    const a = await seedAccount("a");
    const b = await seedAccount("b");
    const ana = await seedProfessional(a.id, "ana");
    const otro = await seedProfessional(a.id, "otro");
    const beto = await seedProfessional(b.id, "beto");
    const mine = { ...usage, accountId: a.id, professionalId: ana.id };
    await testDb()
      .insert(AgendaCopilotUsage)
      .values([
        { ...mine, costUsd: 0.25 },
        { ...mine, costUsd: 0.5, outcome: "failed" },
        // Written without a cost (before 0041, or by the previous deploy while
        // it is still live): priced from its tokens at the default prices.
        { ...mine, ...unpriced },
        { ...mine, costUsd: 9, createdAt: end },
        { ...mine, costUsd: 9, createdAt: new Date(start.getTime() - 1) },
        { ...mine, costUsd: 9, accountId: b.id },
        { ...usage, accountId: a.id, professionalId: otro.id, costUsd: 9 },
        { ...usage, accountId: b.id, professionalId: beto.id, costUsd: 9 },
      ]);
    const { countCalls, costOf } = repo();

    expect(await countCalls(a.id, ana.id, start, end)).toBe(3);
    expect(await costOf(a.id, ana.id, start, end)).toBeCloseTo(1.25, 8);
    expect(await countCalls(a.id, ana.id, end, end)).toBe(0);
    expect(await costOf(b.id, ana.id, start, end)).toBeCloseTo(9, 8);
    expect(await costOf(a.id, beto.id, start, end)).toBe(0);
  });

  it("adds every account's cost in [from, to) for the global budget", async () => {
    const a = await seedAccount("a");
    const b = await seedAccount("b");
    await testDb()
      .insert(AgendaCopilotUsage)
      .values([
        { ...usage, accountId: a.id, costUsd: 1.5 },
        { ...usage, accountId: b.id, costUsd: 2.25 },
        { ...usage, accountId: b.id, ...unpriced },
        { ...usage, accountId: b.id, costUsd: 7, createdAt: end },
      ]);

    expect(await repo().totalCost(start, end)).toBeCloseTo(4.25, 8);
    expect(await repo().totalCost(end, end)).toBe(0);
  });

  it("counts the cards of the month and those the professional discarded or corrected", async () => {
    const a = await seedAccount("ana");
    await testDb()
      .insert(AgendaCopilotUsage)
      .values([
        {
          ...usage,
          accountId: a.id,
          tracked: true,
          outcome: "proposal",
          resolution: "confirmed",
        },
        {
          ...usage,
          accountId: a.id,
          tracked: true,
          outcome: "proposal",
          resolution: "cancelled",
        },
        {
          ...usage,
          accountId: a.id,
          tracked: true,
          outcome: "proposal",
          resolution: "replaced",
        },
        {
          ...usage,
          accountId: a.id,
          tracked: true,
          outcome: "day_log",
          resolution: "edited",
        },
        { ...usage, accountId: a.id, tracked: true, outcome: "day_log" },
        { ...usage, accountId: a.id, tracked: true, outcome: "schedule" },
        // Recorded before cards reported back: it could never be discarded.
        { ...usage, accountId: a.id, outcome: "proposal", tracked: false },
      ]);

    expect(await repo().listMonthlyUsage([a.id], start, end)).toEqual([
      expect.objectContaining({ calls: 7, cards: 5, discarded: 3 }),
    ]);
  });

  it("resolves an account's own card once and ignores other accounts and other answers", async () => {
    const a = await seedAccount("a");
    const b = await seedAccount("b");
    const [card, schedule] = await testDb()
      .insert(AgendaCopilotUsage)
      .values([
        { ...usage, accountId: a.id, outcome: "proposal" },
        { ...usage, accountId: a.id, outcome: "schedule" },
      ])
      .returning();
    if (!card || !schedule) throw new Error("seed failed");
    const resolutionOf = async (id: string) =>
      (await testDb().select().from(AgendaCopilotUsage)).find(
        (row) => row.id === id,
      )?.resolution;

    await repo().resolve(b.id, card.id, "cancelled");
    expect(await resolutionOf(card.id)).toBeNull();

    await repo().resolve(a.id, card.id, "replaced");
    await repo().resolve(a.id, card.id, "confirmed");
    expect(await resolutionOf(card.id)).toBe("replaced");

    await repo().resolve(a.id, schedule.id, "confirmed");
    expect(await resolutionOf(schedule.id)).toBeNull();
  });
});
