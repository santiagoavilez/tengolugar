import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { Booking, eq, WhatsAppMessage } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { createWhatsAppMessageRepository } from "../whatsapp-message.repository";

const repo = () =>
  createWhatsAppMessageRepository(
    testDb() as unknown as Parameters<
      typeof createWhatsAppMessageRepository
    >[0],
  );

const MONTH_START = new Date("2026-03-01T00:00:00Z");
const MONTH_END = new Date("2026-04-01T00:00:00Z");
const message = {
  accountId: null,
  bookingId: null,
  template: "booking_code",
  category: "authentication",
  wamid: "wamid.1",
  outcome: "sent",
  phoneLast3: "678",
  estimatedCostUsd: "0.0299",
  createdAt: MONTH_START,
} as const;

describe("WhatsApp message repository", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  it("records signup sends with no account and retains booking sends after deletion", async () => {
    const a = await seedAccount("ana");
    const pro = await seedProfessional(a.id, "ana");
    const booking = await seedBooking(a.id, pro.id, {
      startsAt: MONTH_START,
      endsAt: MONTH_END,
    });

    await repo().record(message);
    await repo().record({ ...message, accountId: a.id, bookingId: booking.id });

    const [linked] = await testDb()
      .select()
      .from(WhatsAppMessage)
      .where(eq(WhatsAppMessage.bookingId, booking.id));
    expect(linked).toMatchObject({
      ...message,
      accountId: a.id,
      bookingId: booking.id,
    });

    await testDb().delete(Booking).where(eq(Booking.id, booking.id));

    const rows = await testDb().select().from(WhatsAppMessage);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining(message),
        expect.objectContaining({
          ...message,
          accountId: a.id,
          bookingId: null,
        }),
      ]),
    );
  });

  it("sums sent and unconfirmed messages by requested account in a half-open UTC month", async () => {
    const a = await seedAccount("ana");
    const b = await seedAccount("beto");
    const c = await seedAccount("cami");
    const { record, listMonthlyCosts } = repo();
    await record({ ...message, accountId: a.id });
    await record({
      ...message,
      accountId: a.id,
      outcome: "unconfirmed",
      wamid: null,
      createdAt: new Date(MONTH_END.getTime() - 1),
    });
    await record({
      ...message,
      accountId: a.id,
      outcome: "failed",
      wamid: null,
    });
    await record({ ...message, accountId: a.id, createdAt: MONTH_END });
    await record({
      ...message,
      accountId: a.id,
      createdAt: new Date(MONTH_START.getTime() - 1),
    });
    await record({ ...message, accountId: b.id });
    await record({ ...message, accountId: c.id });
    await record(message);

    const costs = await listMonthlyCosts([a.id, b.id], MONTH_START, MONTH_END);
    expect(costs).toHaveLength(2);
    expect(costs).toEqual(
      expect.arrayContaining([
        { accountId: a.id, messages: 2, estimatedUsd: 0.0598 },
        { accountId: b.id, messages: 1, estimatedUsd: 0.0299 },
      ]),
    );
    expect(await listMonthlyCosts([a.id], MONTH_START, MONTH_END)).toEqual([
      { accountId: a.id, messages: 2, estimatedUsd: 0.0598 },
    ]);
  });

  it("counts one account's sent and unconfirmed messages of every template in the month", async () => {
    const a = await seedAccount("ana");
    const b = await seedAccount("beto");
    await repo().record({ ...message, accountId: a.id });
    await repo().record({
      ...message,
      accountId: a.id,
      template: "booking_reminder_v2",
      category: "utility",
      outcome: "unconfirmed",
    });
    await repo().record({ ...message, accountId: a.id, outcome: "failed" });
    await repo().record({ ...message, accountId: a.id, createdAt: MONTH_END });
    await repo().record({ ...message, accountId: b.id });

    expect(await repo().countSent(a.id, MONTH_START, MONTH_END)).toBe(2);
  });
});
