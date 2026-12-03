import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { Booking, Service } from "@acme/db";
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
import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { createPublicBookingRepository } from "../../public-booking/public-booking.repository";
import { createPublicBookingService } from "../../public-booking/public-booking.service";
import { createDepositRepository } from "../deposit.repository";
import { createDepositService } from "../deposit.service";
import { createDepositProofPruneRepository } from "../prune-deposit-proofs.repository";

const revision = (publicId: string) =>
  createHash("md5").update(publicId).digest("hex");
const now = new Date("2026-11-29T00:00:00Z");
const plusHours = (hours: number) =>
  new Date(now.getTime() + hours * 3_600_000);
const repo = () =>
  createDepositRepository(
    testDb() as unknown as Parameters<typeof createDepositRepository>[0],
  );
const pruneRepo = () =>
  createDepositProofPruneRepository(
    testDb() as unknown as Parameters<
      typeof createDepositProofPruneRepository
    >[0],
  );

async function seedScope(slug: string, accountId?: string) {
  const ownerId = accountId ?? (await seedAccount(slug)).id;
  const professional = await seedProfessional(ownerId, slug);
  return { accountId: ownerId, professionalId: professional.id };
}

function proofBooking(
  scope: Awaited<ReturnType<typeof seedScope>>,
  hour: number,
  over: Partial<typeof Booking.$inferInsert> = {},
) {
  return seedBooking(scope.accountId, scope.professionalId, {
    startsAt: plusHours(hour),
    endsAt: plusHours(hour + 1),
    status: "pending_deposit",
    depositAmount: 2000,
    depositProofPublicId: `proof-${hour}`,
    depositProofUploadedAt: plusHours(-hour),
    clientName: "Ana",
    clientPhone: "5491112345678",
    ...over,
  });
}

describe("deposit repositories (real Postgres)", () => {
  beforeAll(setupTestDb);
  beforeEach(truncateAll);
  afterAll(closeTestDb);

  it.each([
    { status: "confirmed" },
    { status: "confirmed", payAtVenue: true },
    { status: "cancelled", reason: "unreadable" },
  ] as const)(
    "refuses to resolve a replaced receipt: %j",
    async (resolution) => {
      const own = await seedScope("own");
      const booking = await proofBooking(own, 2);
      const [original] = await repo().listPending(own, now);
      if (!original) throw new Error("missing original receipt");
      const staleResolution = () =>
        repo().resolve(
          own,
          booking.id,
          now,
          resolution,
          original.receiptRevision,
        );
      await testDb()
        .update(Booking)
        .set({ depositProofPublicId: "replacement-in-the-same-millisecond" })
        .where(eq(Booking.id, booking.id));

      await expect(staleResolution()).resolves.toBeUndefined();
      const [replacement] = await repo().listPending(own, now);
      if (!replacement) throw new Error("missing replacement receipt");
      expect(replacement.receiptRevision).not.toBe(original.receiptRevision);
      await expect(
        repo().resolve(
          own,
          booking.id,
          now,
          resolution,
          replacement.receiptRevision,
        ),
      ).resolves.toMatchObject({ id: booking.id });
    },
  );

  it("projects a cap-blocked late receipt without calling the slot taken", async () => {
    const own = await seedScope("own");
    const booking = await proofBooking(own, 2, {
      status: "expired",
      lateProof: true,
      holdExpiresAt: null,
    });
    await expect(repo().listPending(own, now)).resolves.toMatchObject([
      { bookingId: booking.id, lateReason: "phone_limit" },
    ]);
  });

  it("projects a receipt that arrived after the start apart from the phone cap", async () => {
    const own = await seedScope("own");
    const booking = await proofBooking(own, 2, {
      status: "expired",
      lateProof: true,
      holdExpiresAt: null,
      depositProofUploadedAt: plusHours(3),
    });
    await expect(repo().listPending(own, now)).resolves.toMatchObject([
      { bookingId: booking.id, lateReason: "started" },
    ]);
  });

  it("keeps an unresolved late receipt scoped and out of pruning until it is resolved", async () => {
    const own = await seedScope("own");
    const colleague = await seedScope("colleague", own.accountId);
    const late = await proofBooking(own, 2, {
      status: "expired",
      lateProof: true,
      depositProofUploadedAt: plusHours(-1000),
      holdExpiresAt: plusHours(-1),
    });
    expect(await repo().listPending(own, now)).toMatchObject([
      { bookingId: late.id, lateReason: "taken" },
    ]);
    expect(await repo().listPending(colleague, now)).toEqual([]);
    const read = vi.fn().mockResolvedValue({
      body: new Response("private late proof").body,
      contentType: "image/png",
    });
    const proxy = createDepositService({
      repository: repo(),
      proofs: { read },
      onCancelled: vi.fn(),
      now: () => now,
    });
    const access = { kind: "individual" } as const;
    const proof = await proxy.openProof(
      own,
      access,
      late.id,
      revision("proof-2"),
    );
    await expect(new Response(proof.body).text()).resolves.toBe(
      "private late proof",
    );
    await expect(
      proxy.openProof(colleague, access, late.id, revision("proof-2")),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(read).toHaveBeenCalledOnce();
    expect(await pruneRepo().findExpiredProofs(plusHours(-720), 20)).toEqual(
      [],
    );
    expect(await repo().resolveLate(colleague, late.id, now)).toBeUndefined();
    expect(await repo().resolveLate(own, late.id, now)).toEqual({
      id: late.id,
    });
    expect(await repo().resolveLate(own, late.id, now)).toBeUndefined();
    expect(await repo().listPending(own, now)).toEqual([]);
    expect(
      await pruneRepo().findExpiredProofs(plusHours(-720), 20),
    ).toHaveLength(1);
  });

  it("confirms the received proof as pay-at-venue in one guarded write", async () => {
    const own = await seedScope("own");
    const b = await proofBooking(own, 2);
    await expect(
      repo().resolve(
        own,
        b.id,
        now,
        { status: "confirmed", payAtVenue: true },
        revision("proof-2"),
      ),
    ).resolves.toMatchObject({ id: b.id });
    await expect(
      repo().resolve(
        own,
        b.id,
        now,
        { status: "cancelled", reason: "other" },
        revision("proof-2"),
      ),
    ).resolves.toBeUndefined();
    const row = await testDb().query.Booking.findFirst({
      where: eq(Booking.id, b.id),
    });
    expect(row).toMatchObject({
      status: "confirmed",
      payAtVenue: true,
      depositResolvedAt: now,
    });
  });

  it("lists only scoped, live, proven pending bookings, oldest proof first", async () => {
    const own = await seedScope("own");
    const abroad = await seedScope("foreign");
    const colleague = await seedScope("colleague", own.accountId);
    const [service] = await testDb()
      .insert(Service)
      .values({
        ...own,
        name: "Corte",
        price: 5000,
        durationMin: 60,
      })
      .returning();
    if (!service) throw new Error("Could not seed the service");
    const later = await proofBooking(own, 2, { holdExpiresAt: plusHours(1) });
    const earlier = await proofBooking(own, 3, { serviceId: service.id });
    await proofBooking(own, 4, { holdExpiresAt: now });
    await proofBooking(own, 5, {
      depositProofPublicId: null,
      depositProofUploadedAt: null,
    });
    await proofBooking(own, 6, { status: "confirmed" });
    const foreign = await proofBooking(abroad, 7);
    await proofBooking(colleague, 8);

    await expect(repo().listPending(own, now)).resolves.toEqual([
      {
        bookingId: earlier.id,
        startsAt: earlier.startsAt,
        amount: 2000,
        uploadedAt: plusHours(-3),
        receiptRevision: revision("proof-3"),
        lateReason: null,
        proofIsPdf: false,
        service: "Corte",
        clientName: "Ana",
        clientPhone: "5491112345678",
      },
      {
        bookingId: later.id,
        startsAt: later.startsAt,
        amount: 2000,
        uploadedAt: plusHours(-2),
        receiptRevision: revision("proof-2"),
        lateReason: null,
        proofIsPdf: false,
        service: null,
        clientName: "Ana",
        clientPhone: "5491112345678",
      },
    ]);
    await expect(
      repo().listPending({ ...own, accountId: abroad.accountId }, now),
    ).resolves.toEqual([]);
    await expect(
      repo().findProof(own, foreign.id, revision("proof-3")),
    ).resolves.toBeUndefined();
    await expect(
      repo().findProof(
        { ...own, accountId: abroad.accountId },
        earlier.id,
        revision("proof-3"),
      ),
    ).resolves.toBeUndefined();
    await expect(
      repo().findProof(own, earlier.id, revision("proof-3")),
    ).resolves.toEqual({ publicId: "proof-3" });
    // A card opened before the client replaced the receipt never gets the new one.
    await expect(
      repo().findProof(own, earlier.id, revision("replaced-proof")),
    ).resolves.toBeUndefined();
  });

  it("guards approvals and rejections by both tenant IDs, live hold and pending status", async () => {
    const own = await seedScope("own");
    const foreign = await seedScope("foreign");
    const a = await proofBooking(own, 2);
    const b = await proofBooking(own, 3);
    const expired = await proofBooking(own, 4, { holdExpiresAt: now });
    const abroad = await proofBooking(foreign, 5);
    const unpaid = await proofBooking(own, 6, {
      holdExpiresAt: plusHours(1),
      depositProofUploadedAt: null,
      depositProofPublicId: null,
    });
    const approve = { status: "confirmed" } as const;
    const reject = { status: "cancelled", reason: "unreadable" } as const;

    await expect(
      repo().resolve(own, abroad.id, now, approve, revision("proof-5")),
    ).resolves.toBeUndefined();
    await expect(
      repo().resolve(
        { ...own, accountId: foreign.accountId },
        a.id,
        now,
        approve,
        revision("proof-2"),
      ),
    ).resolves.toBeUndefined();
    await expect(
      repo().resolve(own, expired.id, now, approve, revision("proof-4")),
    ).resolves.toBeUndefined();
    await expect(
      repo().resolve(own, unpaid.id, now, approve, revision("proof-6")),
    ).resolves.toBeUndefined();

    await expect(
      repo().resolve(own, a.id, now, approve, revision("proof-2")),
    ).resolves.toEqual({
      id: a.id,
      startsAt: a.startsAt,
      kind: "appointment",
      clientPhone: "5491112345678",
    });
    await expect(
      repo().resolve(own, a.id, now, approve, revision("proof-2")),
    ).resolves.toBeUndefined();
    await expect(
      repo().resolve(own, b.id, now, reject, revision("proof-3")),
    ).resolves.toEqual({
      id: b.id,
      startsAt: b.startsAt,
      kind: "appointment",
      clientPhone: "5491112345678",
    });
    await expect(
      repo().resolve(own, b.id, now, reject, revision("proof-3")),
    ).resolves.toBeUndefined();

    const read = (id: string) =>
      testDb().select().from(Booking).where(eq(Booking.id, id));
    expect(await read(a.id)).toMatchObject([
      {
        status: "confirmed",
        depositResolvedAt: now,
        depositRejectionReason: null,
      },
    ]);
    expect(await read(b.id)).toMatchObject([
      {
        status: "cancelled",
        depositResolvedAt: now,
        depositRejectionReason: "unreadable",
        cancelledBy: "professional",
        cancelledAt: now,
      },
    ]);
    expect(await read(abroad.id)).toMatchObject([
      { status: "pending_deposit", depositResolvedAt: null },
    ]);
    expect(await read(expired.id)).toMatchObject([
      { status: "pending_deposit", depositResolvedAt: null },
    ]);
  });

  it.each(["replacement", "approval"] as const)(
    "keeps the approved receipt revision when %s writes first",
    async (first) => {
      const scope = await seedScope("own");
      const token = "proof-revision-race";
      const originalId = "proof-2";
      const booking = await proofBooking(scope, 2, { accessToken: token });
      const repository = repo();
      const onBooked = vi.fn();
      const deposit = createDepositService({
        repository,
        onBooked,
        onCancelled: vi.fn(),
        proofs: { read: vi.fn() },
        now: () => now,
      });
      const approve = () =>
        deposit.approveDeposit(
          scope,
          { kind: "individual" },
          booking.id,
          revision(originalId),
        );
      const upload = vi.fn<DepositProofStoragePort["upload"]>(async () => {
        if (first === "approval") {
          // The replacement has started uploading but has not changed the row.
          await expect(approve()).resolves.toEqual({
            id: booking.id,
            status: "confirmed",
          });
        }
      });
      const destroy = vi.fn<DepositProofStoragePort["destroy"]>();
      const client = createPublicBookingService({
        repository: createPublicBookingRepository(
          testDb() as unknown as Parameters<
            typeof createPublicBookingRepository
          >[0],
          () => now,
        ),
        phoneVerification: verifiedPhonePort(),
        depositProofs: { folder: "test", upload, destroy },
        now: () => now,
      });
      const replace = () =>
        client.uploadDepositProof(
          token,
          new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)]),
        );

      if (first === "replacement") {
        const resolve = repository.resolve.bind(repository);
        vi.spyOn(repository, "resolve").mockImplementationOnce(
          async (...args) => {
            // The staff request has read the pending state but not written yet.
            await expect(replace()).resolves.toEqual({ ok: true });
            return resolve(...args);
          },
        );
        await expect(approve()).rejects.toMatchObject({
          code: "PRECONDITION_FAILED",
        });
      } else {
        await expect(replace()).rejects.toMatchObject({
          code: "PRECONDITION_FAILED",
        });
      }

      expect(upload).toHaveBeenCalledOnce();
      const replacementId = upload.mock.calls[0]?.[0];
      const stored = await testDb().query.Booking.findFirst({
        where: eq(Booking.id, booking.id),
      });
      if (first === "replacement") {
        expect(stored).toMatchObject({
          status: "pending_deposit",
          depositResolvedAt: null,
          depositProofUploadedAt: now,
          depositProofPublicId: replacementId,
        });
        expect(destroy).toHaveBeenCalledExactlyOnceWith(originalId);
        expect(onBooked).not.toHaveBeenCalled();
      } else {
        expect(stored).toMatchObject({
          status: "confirmed",
          depositResolvedAt: now,
          depositProofUploadedAt: booking.depositProofUploadedAt,
          depositProofPublicId: originalId,
        });
        expect(destroy).toHaveBeenCalledExactlyOnceWith(replacementId);
        expect(onBooked).toHaveBeenCalledExactlyOnceWith(
          scope.professionalId,
          booking.clientPhone,
          scope.accountId,
        );
      }
    },
  );

  it("prunes strictly older receipts across all accounts of resolved bookings, clearing only exact scoped IDs", async () => {
    const own = await seedScope("own");
    const foreign = await seedScope("foreign");
    const old = plusHours(-721);
    const cutoff = plusHours(-720);
    const removed = await proofBooking(own, 2, {
      depositProofUploadedAt: old,
      status: "confirmed",
    });
    const keep = await proofBooking(foreign, 3, {
      depositProofUploadedAt: plusHours(-720.5),
      status: "cancelled",
    });
    const newer = await proofBooking(foreign, 4, {
      depositProofUploadedAt: plusHours(-719),
    });
    await proofBooking(own, 5, { depositProofUploadedAt: cutoff });
    // A receipt still awaiting a decision is kept: clearing it would hide the
    // booking from the queue while it keeps holding the slot.
    await proofBooking(own, 7, {
      depositProofUploadedAt: old,
      holdExpiresAt: null,
    });
    await proofBooking(own, 6, {
      depositProofPublicId: null,
      depositProofUploadedAt: old,
    });

    await expect(pruneRepo().findExpiredProofs(cutoff, 500)).resolves.toEqual([
      { accountId: own.accountId, publicId: "proof-2" },
      { accountId: foreign.accountId, publicId: "proof-3" },
    ]);
    await expect(
      pruneRepo().findExpiredProofs(cutoff, 1),
    ).resolves.toHaveLength(1);
    await expect(
      pruneRepo().findReferencedProofs(["proof-3", "proof-4", "orphan"]),
    ).resolves.toEqual(expect.arrayContaining(["proof-3", "proof-4"]));
    await expect(
      pruneRepo().clearGoneProofs(own.accountId, ["proof-2", "proof-3"]),
    ).resolves.toBe(1);
    const read = (id: string) =>
      testDb().select().from(Booking).where(eq(Booking.id, id));
    expect(await read(removed.id)).toMatchObject([
      { depositProofPublicId: null, depositProofUploadedAt: old },
    ]);
    expect(await read(keep.id)).toMatchObject([
      { depositProofPublicId: "proof-3" },
    ]);
    expect(await read(newer.id)).toMatchObject([
      { depositProofPublicId: "proof-4" },
    ]);
  });
});
