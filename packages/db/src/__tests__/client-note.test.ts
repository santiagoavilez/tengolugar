import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { ClientNote, ClientRecordSchema, SaveClientNoteSchema } from "../index";

describe("client notes", () => {
  it("has tenant ownership, a composite barber FK and one note per barber/client", () => {
    const config = getTableConfig(ClientNote);
    expect(config.columns.map((c) => c.name)).toEqual([
      "id",
      "accountId",
      "professionalId",
      "clientKey",
      "note",
      "createdAt",
      "updatedAt",
    ]);
    expect(
      config.foreignKeys.some(
        (fk) =>
          fk
            .reference()
            .columns.map((c) => c.name)
            .join(",") === "accountId,professionalId",
      ),
    ).toBe(true);
    expect(
      config.uniqueConstraints.map((u) => u.columns.map((c) => c.name)),
    ).toContainEqual(["professionalId", "clientKey"]);
  });

  it("accepts clearing and 1000 characters, rejects longer notes and strips ownership", () => {
    for (const note of ["", "x".repeat(1000)]) {
      expect(
        SaveClientNoteSchema.parse({
          clientKey: "name:ana",
          note,
          accountId: "evil",
          professionalId: "evil",
        }),
      ).toEqual({ clientKey: "name:ana", note });
    }
    expect(
      SaveClientNoteSchema.safeParse({
        clientKey: "name:ana",
        note: "x".repeat(1001),
      }).success,
    ).toBe(false);
    expect(ClientRecordSchema.safeParse({ clientKey: "" }).success).toBe(false);
  });
});
