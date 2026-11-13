import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Service } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createBookingRepository } from "../booking.repository";

const repo = () =>
  createBookingRepository(
    testDb() as unknown as Parameters<typeof createBookingRepository>[0],
  );
const at = (day: number) => new Date(Date.UTC(2026, 10, day, 13));

describe("client history (real Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  const setup = async () => {
    const a = await seedAccount("a");
    const b = await seedAccount("b");
    const p = await seedProfessional(a.id, "a");
    const sibling = await seedProfessional(a.id, "sibling");
    const foreign = await seedProfessional(b.id, "b");
    const [service] = await testDb()
      .insert(Service)
      .values({
        accountId: a.id,
        professionalId: p.id,
        name: "Corte",
        price: 9000,
        durationMin: 30,
      })
      .returning();
    for (const [day, status, price] of [
      [1, "completed", 5000],
      [2, "no_show", null],
      [3, "cancelled", 0],
      [4, "confirmed", 7000],
    ] as const) {
      await seedBooking(a.id, p.id, {
        startsAt: at(day),
        endsAt: new Date(at(day).getTime() + 1800000),
        clientName: "Ana",
        clientPhone: day === 1 ? "+54 9 2984 123456" : "5492984123456",
        serviceId: service?.id,
        status,
        price,
      });
    }
    await seedBooking(a.id, p.id, {
      startsAt: at(5),
      endsAt: new Date(at(5).getTime() + 1800000),
      clientName: "  BETO ",
      clientPhone: null,
    });
    await seedBooking(a.id, p.id, {
      startsAt: at(6),
      endsAt: new Date(at(6).getTime() + 1800000),
      kind: "block",
    });
    return { a, b, p, sibling, foreign };
  };

  it("uses the list's canonical key and includes all appointment statuses, newest first at booked prices", async () => {
    const { a, p } = await setup();
    expect((await repo().listClients(a.id, p.id)).map((c) => c.key)).toEqual([
      "name:beto",
      "5492984123456",
    ]);
    const visits = await repo().listClientVisits(a.id, p.id, "5492984123456");
    expect(visits.map((v) => v.status)).toEqual([
      "confirmed",
      "cancelled",
      "no_show",
      "completed",
    ]);
    expect(visits.map((v) => v.price)).toEqual([7000, 0, 9000, 5000]);
    expect(visits[0]).toMatchObject({ serviceName: "Corte", startsAt: at(4) });
    expect(await repo().listClientVisits(a.id, p.id, "name:beto")).toHaveLength(
      1,
    );
  });

  for (const scope of [
    "another account",
    "another barber",
    "mismatched pair",
  ] as const) {
    it(`returns no client history for ${scope}`, async () => {
      const { a, b, p, sibling, foreign } = await setup();
      const [accountId, professionalId] =
        scope === "another account"
          ? [b.id, foreign.id]
          : scope === "another barber"
            ? [a.id, sibling.id]
            : [b.id, p.id];
      expect(
        await repo().listClientVisits(
          accountId,
          professionalId,
          "5492984123456",
        ),
      ).toEqual([]);
    });
  }
});
