import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ClientNote } from "@acme/db";
import {
  closeTestDb,
  pgErrorCode,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createClientsRepository } from "../clients.repository";

const repo = () =>
  createClientsRepository(
    testDb() as unknown as Parameters<typeof createClientsRepository>[0],
  );

describe("client notes repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  const setup = async () => {
    const a = await seedAccount("a");
    const b = await seedAccount("b");
    const p = await seedProfessional(a.id, "a");
    const sibling = await seedProfessional(a.id, "sibling");
    const foreign = await seedProfessional(b.id, "b");
    await repo().saveNote(a.id, p.id, "name:ana", "Tijera");
    return { a, b, p, sibling, foreign };
  };

  it("upserts one note, preserves its creation and clears it", async () => {
    const { a, p } = await setup();
    const first = await repo().findNote(a.id, p.id, "name:ana");
    await repo().saveNote(a.id, p.id, "name:ana", "Máquina");
    expect(await repo().findNote(a.id, p.id, "name:ana")).toMatchObject({
      note: "Máquina",
      createdAt: first?.createdAt,
    });
    expect(await testDb().select().from(ClientNote)).toHaveLength(1);
    await repo().saveNote(a.id, p.id, "name:ana", "");
    expect(await repo().findNote(a.id, p.id, "name:ana")).toBeNull();
  });

  for (const scope of [
    "another account",
    "another barber",
    "mismatched pair",
  ] as const) {
    it(`isolates reads, timezone and writes from ${scope}`, async () => {
      const { a, b, p, sibling, foreign } = await setup();
      const [accountId, professionalId] =
        scope === "another account"
          ? [b.id, foreign.id]
          : scope === "another barber"
            ? [a.id, sibling.id]
            : [b.id, p.id];
      expect(
        await repo().findNote(accountId, professionalId, "name:ana"),
      ).toBeNull();
      expect(await repo().findTimezone(accountId, professionalId)).toBe(
        scope === "mismatched pair" ? null : a.timezone,
      );
      if (scope === "mismatched pair") {
        await expect(
          repo().saveNote(accountId, professionalId, "name:ana", "overwrite"),
        ).rejects.toBeDefined();
      } else {
        await repo().saveNote(accountId, professionalId, "name:ana", "other");
      }
      await repo().saveNote(accountId, professionalId, "name:ana", "");
      expect(await repo().findNote(a.id, p.id, "name:ana")).toMatchObject({
        note: "Tijera",
      });
    });
  }

  it("enforces composite ownership and the note length in Postgres", async () => {
    const { a, b, p } = await setup();
    const error = await testDb()
      .insert(ClientNote)
      .values({
        accountId: b.id,
        professionalId: p.id,
        clientKey: "name:b",
        note: "bad",
      })
      .catch((e: unknown) => e);
    expect(pgErrorCode(error)).toBe("23503");
    await expect(
      testDb()
        .insert(ClientNote)
        .values({
          accountId: a.id,
          professionalId: p.id,
          clientKey: "name:b",
          note: "x".repeat(1001),
        }),
    ).rejects.toBeDefined();
  });
});
