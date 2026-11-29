import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { Booking, BookingReminder, eq } from "@acme/db";
import {
  closeTestDb,
  seedAccount,
  seedBooking,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "@acme/db/testing";

import { UnconfirmedSendError } from "../../../lib/unconfirmed-send-error";
import { createDepositHoldRepository } from "../deposit-holds.repository";
import { createDepositHoldJob } from "../deposit-holds.service";

const NOW = new Date("2026-11-30T12:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const DEVICE = {
  endpoint: "https://fcm.googleapis.com/device",
  p256dh: "key",
  auth: "auth",
};

beforeAll(setupTestDb);
beforeEach(truncateAll);
afterAll(closeTestDb);

async function setup() {
  const db = testDb();
  const account = await seedAccount("own");
  const professional = await seedProfessional(account.id, "ana");
  const book = (
    minutes: number,
    created: number,
    expires: number,
    extra: Partial<typeof Booking.$inferInsert> = {},
  ) =>
    seedBooking(account.id, professional.id, {
      startsAt: at(minutes),
      endsAt: at(minutes + 30),
      createdAt: at(created),
      holdExpiresAt: at(expires),
      accessToken: `token-${minutes}`,
      status: "pending_deposit",
      locationName: "Estudio Ana",
      ...extra,
    });
  const subscribe = (bookingId: string) =>
    db
      .insert(BookingReminder)
      .values({ accountId: account.id, bookingId, ...DEVICE });
  const repository = createDepositHoldRepository(
    db as unknown as Parameters<typeof createDepositHoldRepository>[0],
  );
  const send = vi.fn().mockResolvedValue({ ok: true });
  const run = createDepositHoldJob({
    repository,
    sender: { send },
    now: () => NOW,
    log: vi.fn(),
  });
  const read = async (bookingId: string) =>
    (await db.select().from(Booking).where(eq(Booking.id, bookingId)))[0];
  return { book, subscribe, send, run, db, read };
}

it("claims the one-third reminder exactly once across overlapping runs and skips ineligible holds", async () => {
  const { book, subscribe, send, run, read } = await setup();
  const due = await book(60, -20, 10);
  const before = await book(120, -19, 11);
  const short = await book(180, -6, 3);
  const noDevice = await book(240, -20, 10);
  await Promise.all([
    subscribe(due.id),
    subscribe(before.id),
    subscribe(short.id),
  ]);

  await Promise.all([run(), run()]);
  await run();

  expect(send).toHaveBeenCalledExactlyOnceWith(DEVICE, {
    title: "Seña pendiente",
    body: "Te quedan 10 min para mandar la seña de tu turno del 30/11 con Estudio Ana. Si no, se libera el lugar.",
    url: "/reserva/token-60",
  });
  expect((await read(due.id))?.depositReminderSentAt).toEqual(NOW);
  for (const booking of [before, short, noDevice])
    expect((await read(booking.id))?.depositReminderSentAt).toBeNull();
});

it("expires unpaid holds at the deadline regardless of subscription, and only its write winner pushes", async () => {
  const { book, subscribe, send, run, read } = await setup();
  const due = await book(60, -30, 0);
  const noDevice = await book(120, -30, -1);
  const submitted = await book(180, -30, 0, { depositProofUploadedAt: at(-1) });
  await subscribe(due.id);

  await Promise.all([run(), run()]);
  await run();

  expect(await read(due.id)).toMatchObject({
    status: "expired",
    cancelledAt: null,
    holdExpiresAt: NOW,
  });
  expect(await read(noDevice.id)).toMatchObject({ status: "expired" });
  expect(await read(submitted.id)).toMatchObject({ status: "pending_deposit" });
  expect(send).toHaveBeenCalledExactlyOnceWith(
    DEVICE,
    expect.objectContaining({
      title: "La seña venció",
      url: "/reserva/token-60",
    }),
  );
});

it("deletes a gone subscription but keeps unconfirmed claims without retrying", async () => {
  const { book, subscribe, send, run, db, read } = await setup();
  const gone = await book(60, -20, 10);
  const unconfirmed = await book(120, -20, 10);
  await Promise.all([subscribe(gone.id), subscribe(unconfirmed.id)]);
  send.mockImplementation((_device, notice: { url: string }) => {
    if (notice.url.endsWith("-120"))
      throw new UnconfirmedSendError("Push", "timeout");
    return Promise.resolve({ ok: false, gone: true, error: "status 410" });
  });

  expect(await run()).toMatchObject({ dropped: 1, unconfirmed: 1 });
  expect(await db.select().from(BookingReminder)).toMatchObject([
    { bookingId: unconfirmed.id },
  ]);
  expect((await read(unconfirmed.id))?.depositReminderSentAt).toEqual(NOW);
  await run();
  expect(send).toHaveBeenCalledTimes(2);
});
