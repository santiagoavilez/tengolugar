import { expect, it, vi } from "vitest";

import type { PublicBookingRepository } from "../public-booking.repository";
import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { createPublicBookingService } from "../public-booking.service";

const NOW = new Date("2026-11-05T12:00:00Z");
const HOLD = new Date(NOW.getTime() + 30 * 60_000);
const booking = {
  accountId: "account",
  professionalId: "professional",
  id: "booking",
  status: "pending_deposit",
  holdExpiresAt: HOLD,
  depositProofPublicId: null,
  startsAt: new Date("2026-11-09T13:00:00Z"),
};
const TOKEN = "private-booking-token";
const SCOPE = {
  accountId: "account",
  professionalId: "professional",
  id: "booking",
  token: TOKEN,
};
const PUBLIC_ID = "test/deposit-proofs/account/booking";
const image = (bytes: number[], type = "application/octet-stream") =>
  new Blob([Uint8Array.from(bytes)], { type });
const jpeg = image([0xff, 0xd8, 0xff, 0xe0]);

function createTestService() {
  const record = vi.fn().mockResolvedValue(true);
  const findByToken = vi.fn().mockResolvedValue({
    booking,
    service: { name: "Manicura" },
    timezone: "America/Argentina/Buenos_Aires",
  });
  const withDepositProofSlot = vi.fn<
    PublicBookingRepository["withDepositProofSlot"]
  >(async (_scope, run) => {
    await run({ ...booking, status: "pending_deposit" }, record);
    return true;
  });
  const repository = { findByToken, withDepositProofSlot };
  const upload = vi.fn().mockResolvedValue(undefined);
  const destroy = vi.fn().mockResolvedValue(undefined);
  const recordNotice = vi.fn().mockResolvedValue(undefined);
  const notifyBarber = vi.fn().mockResolvedValue(undefined);
  const now = vi.fn().mockReturnValue(NOW);
  const service = createPublicBookingService({
    repository: repository as unknown as PublicBookingRepository,
    phoneVerification: verifiedPhonePort(),
    depositProofs: { upload, destroy, folder: "test" },
    now,
    recordNotice,
    notifyBarber,
  });
  return {
    service,
    repository,
    upload,
    destroy,
    record,
    now,
    recordNotice,
    notifyBarber,
  };
}

it.each([
  [jpeg, "image/jpeg"],
  [image([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"],
  [new Blob(["RIFF\x00\x00\x00\x00WEBP"]), "image/webp"],
] as const)(
  "uploads a magic-byte image, stores its ID with a fresh timestamp, then notifies (%s)",
  async (file, mime) => {
    const {
      service,
      repository,
      upload,
      record,
      destroy,
      now,
      recordNotice,
      notifyBarber,
    } = createTestService();
    const uploadedAt = new Date(NOW.getTime() + 500);
    now.mockReturnValueOnce(NOW).mockReturnValueOnce(uploadedAt);
    const notice = {
      title: "Nueva seña",
      body: "Recibiste un comprobante para Manicura · lun 9/11 10:00",
      url: "/agenda?fecha=2026-11-09",
    };

    expect(await service.uploadDepositProof(TOKEN, file)).toEqual({ ok: true });

    expect(repository.findByToken).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(repository.withDepositProofSlot).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      expect.any(Function),
    );
    expect(upload).toHaveBeenCalledExactlyOnceWith(
      PUBLIC_ID,
      await file.arrayBuffer(),
      mime,
    );
    expect(record).toHaveBeenCalledExactlyOnceWith(PUBLIC_ID, uploadedAt);
    expect(upload.mock.invocationCallOrder[0]).toBeLessThan(
      record.mock.invocationCallOrder[0] ?? 0,
    );
    expect(recordNotice).toHaveBeenCalledExactlyOnceWith(
      "account",
      "professional",
      {
        kind: "deposit_proof_uploaded",
        ...notice,
      },
    );
    expect(notifyBarber).toHaveBeenCalledExactlyOnceWith(
      "account",
      "professional",
      notice,
    );
    expect(record.mock.invocationCallOrder[0]).toBeLessThan(
      recordNotice.mock.invocationCallOrder[0] ?? 0,
    );
    expect(destroy).not.toHaveBeenCalled();
  },
);

it.each([
  [image([1, 2, 3], "image/png"), "Elegí una imagen JPG, PNG o WebP."],
  [
    new Blob(["\x00\x00\x00\x14ftypheic"]),
    "El formato HEIC no es compatible. Elegí una imagen JPG, PNG o WebP.",
  ],
  [
    new Blob([new Uint8Array(4 * 1024 * 1024 + 1)]),
    "El comprobante no puede superar los 4 MB.",
  ],
] as const)(
  "rejects an invalid file before lookup or storage (%s)",
  async (file, message) => {
    const {
      service,
      repository,
      upload,
      record,
      destroy,
      recordNotice,
      notifyBarber,
    } = createTestService();

    await expect(service.uploadDepositProof(TOKEN, file)).rejects.toMatchObject(
      {
        code: "BAD_REQUEST",
        message,
      },
    );
    expect(repository.findByToken).not.toHaveBeenCalled();
    expect(repository.withDepositProofSlot).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(destroy).not.toHaveBeenCalled();
    expect(recordNotice).not.toHaveBeenCalled();
    expect(notifyBarber).not.toHaveBeenCalled();
  },
);

it("rejects an unknown token without opening a write or sending a notice", async () => {
  const {
    service,
    repository,
    upload,
    record,
    destroy,
    recordNotice,
    notifyBarber,
  } = createTestService();
  repository.findByToken.mockResolvedValueOnce(null);

  await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject({
    code: "NOT_FOUND",
    message: "No encontramos este turno",
  });
  expect(repository.findByToken).toHaveBeenCalledExactlyOnceWith(TOKEN);
  expect(repository.withDepositProofSlot).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
  expect(record).not.toHaveBeenCalled();
  expect(destroy).not.toHaveBeenCalled();
  expect(recordNotice).not.toHaveBeenCalled();
  expect(notifyBarber).not.toHaveBeenCalled();
});

it.each([
  { status: "pending_deposit", holdExpiresAt: NOW },
  { status: "confirmed", holdExpiresAt: null },
] as const)(
  "does not write Cloudinary for a booking that is no longer live and pending (%s)",
  async (state) => {
    const {
      service,
      repository,
      upload,
      record,
      destroy,
      recordNotice,
      notifyBarber,
    } = createTestService();
    repository.withDepositProofSlot.mockImplementationOnce(
      async (_scope, run) => {
        await run({ ...booking, ...state }, record);
        return true;
      },
    );

    await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject(
      {
        code: "PRECONDITION_FAILED",
        message: "Este turno ya no admite comprobantes.",
      },
    );
    expect(repository.withDepositProofSlot).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      expect.any(Function),
    );
    for (const mock of [upload, record, destroy, recordNotice, notifyBarber])
      expect(mock).not.toHaveBeenCalled();
  },
);

it("destroys the just-uploaded asset if the conditional update misses after the hold expires", async () => {
  const { service, upload, record, destroy, now, recordNotice, notifyBarber } =
    createTestService();
  now.mockReturnValueOnce(NOW).mockReturnValueOnce(HOLD);
  record.mockResolvedValueOnce(false);

  await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
    message: "Este turno ya no admite comprobantes.",
  });
  expect(upload).toHaveBeenCalledExactlyOnceWith(
    PUBLIC_ID,
    await jpeg.arrayBuffer(),
    "image/jpeg",
  );
  expect(record).toHaveBeenCalledExactlyOnceWith(PUBLIC_ID, HOLD);
  expect(destroy).toHaveBeenCalledExactlyOnceWith(PUBLIC_ID);
  expect(record.mock.invocationCallOrder[0]).toBeLessThan(
    destroy.mock.invocationCallOrder[0] ?? 0,
  );
  expect(recordNotice).not.toHaveBeenCalled();
  expect(notifyBarber).not.toHaveBeenCalled();
});

it("switches to the replacement booking's canonical ID before removing its moved proof", async () => {
  const {
    service,
    repository,
    upload,
    record,
    destroy,
    recordNotice,
    notifyBarber,
  } = createTestService();
  const previousId = "test/deposit-proofs/account/previous";
  repository.withDepositProofSlot.mockImplementationOnce(
    async (_scope, run) => {
      await run(
        {
          status: "pending_deposit",
          holdExpiresAt: null,
          depositProofPublicId: previousId,
        },
        record,
      );
      expect(destroy).not.toHaveBeenCalled();
      return true;
    },
  );

  expect(await service.uploadDepositProof(TOKEN, jpeg)).toEqual({ ok: true });
  expect(upload).toHaveBeenCalledExactlyOnceWith(
    PUBLIC_ID,
    await jpeg.arrayBuffer(),
    "image/jpeg",
  );
  expect(record).toHaveBeenCalledExactlyOnceWith(PUBLIC_ID, NOW);
  expect(destroy).toHaveBeenCalledExactlyOnceWith(previousId);
  expect(recordNotice).toHaveBeenCalledOnce();
  expect(notifyBarber).toHaveBeenCalledOnce();
});

it("overwrites the same booking's asset and succeeds even when notice delivery fails", async () => {
  const {
    service,
    repository,
    upload,
    record,
    destroy,
    recordNotice,
    notifyBarber,
  } = createTestService();
  repository.withDepositProofSlot.mockImplementationOnce(
    async (_scope, run) => {
      await run(
        {
          status: "pending_deposit",
          holdExpiresAt: null,
          depositProofPublicId: PUBLIC_ID,
        },
        record,
      );
      return true;
    },
  );
  recordNotice.mockRejectedValueOnce(new Error("history unavailable"));
  notifyBarber.mockRejectedValueOnce(new Error("push unavailable"));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    expect(await service.uploadDepositProof(TOKEN, jpeg)).toEqual({ ok: true });
    expect(upload).toHaveBeenCalledExactlyOnceWith(
      PUBLIC_ID,
      await jpeg.arrayBuffer(),
      "image/jpeg",
    );
    expect(record).toHaveBeenCalledExactlyOnceWith(PUBLIC_ID, NOW);
    expect(destroy).not.toHaveBeenCalled();
    expect(recordNotice).toHaveBeenCalledOnce();
    expect(notifyBarber).toHaveBeenCalledOnce();
  } finally {
    log.mockRestore();
  }
});
