import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Account } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createAdminRepository } from "../admin.repository";

const repo = () =>
  createAdminRepository(
    testDb() as unknown as Parameters<typeof createAdminRepository>[0],
  );

const DAY = 86_400_000;
const SINCE = new Date(Date.now() - 7 * DAY);
const slot = (hoursAhead: number) => {
  const startsAt = new Date(Date.now() + hoursAhead * 3_600_000);
  return { startsAt, endsAt: new Date(startsAt.getTime() + 1_800_000) };
};

describe("admin repository", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("lists every account with its new bookings of the week, the link ones apart", async () => {
    const a = await seedAccount("ana");
    const proA = await seedProfessional(a.id, "ana");
    const b = await seedAccount("beto");
    await seedProfessional(b.id, "beto");
    // Ana: two from the public link, one from the panel, one block, one old.
    await seedBooking(a.id, proA.id, { ...slot(1), createdBy: null });
    await seedBooking(a.id, proA.id, { ...slot(2), createdBy: null });
    await seedBooking(a.id, proA.id, { ...slot(3), createdBy: "user_ana" });
    await seedBooking(a.id, proA.id, {
      ...slot(4),
      kind: "block",
      createdBy: "user_ana",
    });
    await seedBooking(a.id, proA.id, {
      ...slot(5),
      createdBy: null,
      createdAt: new Date(Date.now() - 8 * DAY),
    });

    const rows = await repo().listAccounts(SINCE);

    expect(rows).toHaveLength(2);
    const ana = rows.find((r) => r.id === a.id);
    const beto = rows.find((r) => r.id === b.id);
    expect(ana).toMatchObject({
      name: "ana",
      slug: "ana",
      ownerClerkUserId: "user_ana",
      accessStatus: "trial",
      bookings7d: 3,
      linkBookings7d: 2,
    });
    expect(beto).toMatchObject({ bookings7d: 0, linkBookings7d: 0 });
  });

  it("new accounts get a 30-day trial from the database default", async () => {
    const a = await seedAccount("ana");

    const access = await repo().findAccess(a.id);

    if (!access) throw new Error("account not found");
    const days = (access.accessUntil.getTime() - Date.now()) / DAY;
    // Postgres and the host have separate clocks: allow a minute either way.
    const minute = 1 / (24 * 60);
    expect(days).toBeGreaterThan(30 - minute);
    expect(days).toBeLessThan(30 + minute);
  });

  it("updates the access of that account only", async () => {
    const a = await seedAccount("ana");
    const b = await seedAccount("beto");
    const accessUntil = new Date("2027-01-01T03:00:00Z");

    const row = await repo().updateAccess(a.id, {
      accessStatus: "suspended",
      accessUntil,
    });

    expect(row).toMatchObject({ accessStatus: "suspended", accessUntil });
    const [other] = await testDb()
      .select()
      .from(Account)
      .where(eq(Account.id, b.id));
    expect(other?.accessStatus).toBe("trial");
    expect(
      await repo().updateAccess("123e4567-e89b-42d3-a456-426614174000", {
        accessStatus: "active",
      }),
    ).toBeNull();
  });
});
