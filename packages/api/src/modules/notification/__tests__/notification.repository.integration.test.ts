import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Notification } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createNotificationRepository } from "../notification.repository";

const repo = () =>
  createNotificationRepository(
    testDb() as unknown as Parameters<typeof createNotificationRepository>[0],
  );

const seedTwoBarbers = async () => {
  const accA = await seedAccount("a");
  const accB = await seedAccount("b");
  const proA = await seedProfessional(accA.id, "pro-a");
  const proB = await seedProfessional(accB.id, "pro-b");
  return { accA, accB, proA, proB };
};

/** Inserts `n` notices one second apart, oldest first; returns their ids. */
const seedNotices = async (
  accountId: string,
  professionalId: string,
  n: number,
) => {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [row] = await testDb()
      .insert(Notification)
      .values({
        accountId,
        professionalId,
        kind: "booking_created",
        title: `Aviso ${i}`,
        body: "b",
        url: "/agenda",
        createdAt: new Date(Date.UTC(2030, 0, 1, 12, 0, i)),
      })
      .returning();
    if (row) ids.push(row.id);
  }
  return ids;
};

describe("notification repository (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("insert stores an unread notice", async () => {
    const { accA, proA } = await seedTwoBarbers();

    await repo().insert({
      accountId: accA.id,
      professionalId: proA.id,
      kind: "booking_cancelled",
      title: "Turno cancelado",
      body: "Juan canceló Corte",
      url: "/agenda?fecha=2030-01-02",
    });

    const [row] = await repo().listPage(accA.id, proA.id, undefined, 10);
    expect(row).toMatchObject({ title: "Turno cancelado", readAt: null });
  });

  it("pages newest first with a cursor, without gaps or repeats", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const ids = await seedNotices(accA.id, proA.id, 5);
    const newestFirst = [...ids].reverse();

    const first = await repo().listPage(accA.id, proA.id, undefined, 2);
    const second = await repo().listPage(accA.id, proA.id, first[1]?.id, 2);
    const last = await repo().listPage(accA.id, proA.id, second[1]?.id, 2);

    expect([...first, ...second, ...last].map((r) => r.id)).toEqual(
      newestFirst,
    );
  });

  it("never lists, counts or marks another barber's notices", async () => {
    const { accA, accB, proA, proB } = await seedTwoBarbers();
    await seedNotices(accA.id, proA.id, 2);
    const [foreign] = await seedNotices(accB.id, proB.id, 1);

    expect(await repo().listPage(accA.id, proA.id, undefined, 10)).toHaveLength(
      2,
    );
    // A cursor from another barber matches nothing instead of leaking rows.
    expect(await repo().listPage(accA.id, proA.id, foreign, 10)).toEqual([]);
    // B's professional id with A's account id: the pair never matches.
    expect(await repo().countUnread(accA.id, proB.id)).toBe(0);
    await repo().markRead(accA.id, proA.id, foreign ?? "", new Date());
    await repo().markAllRead(accA.id, proA.id, new Date());
    expect(await repo().countUnread(accB.id, proB.id)).toBe(1);
  });

  it("counts unread notices and marks them read, one or all", async () => {
    const { accA, proA } = await seedTwoBarbers();
    const [first] = await seedNotices(accA.id, proA.id, 3);
    const at = new Date("2030-01-02T00:00:00Z");

    expect(await repo().countUnread(accA.id, proA.id)).toBe(3);
    await repo().markRead(accA.id, proA.id, first ?? "", at);
    expect(await repo().countUnread(accA.id, proA.id)).toBe(2);
    // Marking an already read notice again keeps its first read time.
    await repo().markRead(accA.id, proA.id, first ?? "", new Date());
    await repo().markAllRead(accA.id, proA.id, at);
    expect(await repo().countUnread(accA.id, proA.id)).toBe(0);
    const rows = await repo().listPage(accA.id, proA.id, undefined, 10);
    expect(rows.every((r) => r.readAt?.getTime() === at.getTime())).toBe(true);
  });

  it("reads the list straight from its index, with no sort step", async () => {
    const { accA, proA } = await seedTwoBarbers();
    await seedNotices(accA.id, proA.id, 3);

    // Tiny tables always get a seq scan; turn it off to see the planner's choice.
    const plan = await testDb().transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      const query = createNotificationRepository(
        tx as unknown as Parameters<typeof createNotificationRepository>[0],
      ).listPageQuery(accA.id, proA.id, undefined, 10);
      const { sql: text, params } = query.toSQL();
      const result = await tx.execute(
        sql.raw(
          `explain ${text.replace(/\$(\d+)/g, (_, n: string) => {
            const value = params[Number(n) - 1];
            return typeof value === "number"
              ? String(value)
              : `'${String(value)}'`;
          })}`,
        ),
      );
      return result.rows.map((r) => String(Object.values(r)[0])).join("\n");
    });

    expect(plan).toContain("notification_professional_created_idx");
    expect(plan).not.toMatch(/\bSort\b/);
  });
});
