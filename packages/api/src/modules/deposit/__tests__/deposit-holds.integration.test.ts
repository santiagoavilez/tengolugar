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

import type { DepositProofStoragePort } from "../../public-booking/public-booking.service";
import { UnconfirmedSendError } from "../../../lib/unconfirmed-send-error";
import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { createPublicBookingRepository } from "../../public-booking/public-booking.repository";
import { createPublicBookingService } from "../../public-booking/public-booking.service";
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
  return { book, subscribe, send, run, db, read, repository };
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

it.each(["receipt", "expiry"] as const)(
  "keeps a receipt submitted at the deadline when %s writes first",
  async (first) => {
    const { book, subscribe, send, run, read, db, repository } = await setup();
    const due = await book(60, -30, 0, { depositAmount: 2000 });
    await subscribe(due.id);

    const upload = vi.fn<DepositProofStoragePort["upload"]>(async () => {
      if (first === "expiry") {
        // Expiry commits after the client starts uploading, before its write.
        expect(await run()).toMatchObject({
          expired: 1,
          expirySent: 1,
          failed: 0,
        });
        expect(await read(due.id)).toMatchObject({ status: "expired" });
      }
    });
    const destroy = vi.fn<DepositProofStoragePort["destroy"]>();
    const client = createPublicBookingService({
      repository: createPublicBookingRepository(
        db as unknown as Parameters<typeof createPublicBookingRepository>[0],
        () => NOW,
      ),
      phoneVerification: verifiedPhonePort(),
      depositProofs: { folder: "test", upload, destroy },
      now: () => NOW,
    });
    const submit = () =>
      client.uploadDepositProof(
        "token-60",
        new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)]),
      );
    const accepted = { ok: true, outcome: "reactivated" };

    if (first === "receipt") {
      const expire = repository.expire.bind(repository);
      vi.spyOn(repository, "expire").mockImplementationOnce(async (...args) => {
        // The job already selected the unpaid hold: its write must recheck it.
        await expect(submit()).resolves.toEqual(accepted);
        return expire(...args);
      });
      expect(await run()).toMatchObject({
        expired: 0,
        expirySent: 0,
        failed: 0,
      });
    } else {
      await expect(submit()).resolves.toEqual(accepted);
    }

    expect(upload).toHaveBeenCalledOnce();
    const publicId = upload.mock.calls[0]?.[0];
    expect(await read(due.id)).toMatchObject({
      status: "pending_deposit",
      holdExpiresAt: null,
      lateProof: true,
      depositProofUploadedAt: NOW,
      depositProofPublicId: publicId,
    });
    expect(destroy).not.toHaveBeenCalled();
    expect(await run()).toMatchObject({ expired: 0, expirySent: 0, failed: 0 });
    if (first === "expiry") {
      expect(send).toHaveBeenCalledExactlyOnceWith(
        DEVICE,
        expect.objectContaining({
          title: "La seña venció",
          url: "/reserva/token-60",
        }),
      );
    } else {
      expect(send).not.toHaveBeenCalled();
    }
  },
);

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

it("retries a definite transient rejection once under the winning claim", async () => {
  const { book, subscribe, send, run } = await setup();
  const due = await book(60, -20, 10);
  const expiring = await book(120, -30, 0);
  await Promise.all([subscribe(due.id), subscribe(expiring.id)]);
  const attempts = new Map<string, number>();
  send.mockImplementation((_device, notice: { url: string }) => {
    const attempt = (attempts.get(notice.url) ?? 0) + 1;
    attempts.set(notice.url, attempt);
    return Promise.resolve(
      attempt === 1
        ? { ok: false, gone: false, error: "status 503" }
        : { ok: true },
    );
  });

  const runs = await Promise.all([run(), run()]);
  expect(runs.reduce((count, run) => count + run.expirySent, 0)).toBe(1);
  expect(runs.reduce((count, run) => count + run.remindersSent, 0)).toBe(1);
  await run();
  expect(send).toHaveBeenCalledTimes(4);
});

it("drains past the first 25 reminders and counts subscribed eligible holds that expire unsent", async () => {
  const { book, subscribe, send, run } = await setup();
  const missed = await book(60, -30, 0);
  await subscribe(missed.id);
  for (let index = 0; index < 26; index++) {
    const current = await book(
      120 + index * 60,
      -22,
      index === 25 ? 1 : 2 + index * 0.2,
    );
    await subscribe(current.id);
  }

  expect(await run()).toMatchObject({ remindersSent: 26, missedReminders: 1 });
  const reminderCalls = send.mock.calls
    .map(([, notice]) => notice as { url: string })
    .filter(({ url }) => !url.endsWith("-60"));
  expect(reminderCalls.at(-1)?.url).toBe("/reserva/token-1560");
  expect(await run()).toMatchObject({ remindersSent: 0, missedReminders: 0 });
});

it("does not push expiry to a device unsubscribed before the claim", async () => {
  const { book, subscribe, send, run, db, repository } = await setup();
  const due = await book(60, -30, 0);
  await subscribe(due.id);
  const expire = repository.expire.bind(repository);
  vi.spyOn(repository, "expire").mockImplementationOnce(async (...args) => {
    await db
      .delete(BookingReminder)
      .where(eq(BookingReminder.bookingId, due.id));
    return expire(...args);
  });

  expect(await run()).toMatchObject({ expired: 1, expirySent: 0 });
  expect(send).not.toHaveBeenCalled();
});
