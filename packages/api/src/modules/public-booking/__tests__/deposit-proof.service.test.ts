import { expect, it, vi } from "vitest";

import type { PublicBookingRepository } from "../public-booking.repository";
import type { DepositProofStoragePort } from "../public-booking.service";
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
  clientName: "Ana",
  startsAt: new Date("2026-11-09T13:00:00Z"),
};
const TOKEN = "private-booking-token";
const SCOPE = {
  accountId: "account",
  professionalId: "professional",
  id: "booking",
  token: TOKEN,
};
const PUBLIC_ID_PATTERN =
  /^test\/deposit-proofs\/account\/booking\/[a-f0-9]{32}$/;
const image = (bytes: number[], type = "application/octet-stream") =>
  new Blob([Uint8Array.from(bytes)], { type });
const jpeg = image([0xff, 0xd8, 0xff, 0xe0]);

it.each(["cancelled", "no_show", "completed"])(
  "refuses a receipt retry after the reactivated booking becomes %s",
  async (status) => {
    const { service, row, repository, upload, notifyBarber } =
      createTestService();
    repository.findByToken.mockResolvedValue({
      ...row,
      booking: {
        ...booking,
        status,
        lateProof: true,
        depositProofUploadedAt: NOW,
        depositProofPublicId: "late-receipt",
      },
    });
    await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject(
      {
        code: "PRECONDITION_FAILED",
      },
    );
    expect(upload).not.toHaveBeenCalled();
    expect(notifyBarber).not.toHaveBeenCalled();
  },
);

function createTestService() {
  const record = vi
    .fn<PublicBookingRepository["recordDepositProof"]>()
    .mockResolvedValue({ previousPublicId: null });
  const recordLate = vi.fn().mockResolvedValue(null);
  const row = {
    booking,
    service: { name: "Manicura" },
    timezone: "America/Argentina/Buenos_Aires",
  };
  const findByToken = vi.fn().mockResolvedValue(row);
  const withDepositProofSlot = vi.fn();
  const repository = {
    findByToken,
    withDepositProofSlot,
    recordDepositProof: record,
    recordLateDepositProof: recordLate,
  };
  const upload = vi
    .fn<DepositProofStoragePort["upload"]>()
    .mockResolvedValue(undefined);
  const destroy = vi.fn().mockResolvedValue(undefined);
  const readDepositProof = vi.fn();
  const recordNotice = vi.fn().mockResolvedValue(undefined);
  const notifyBarber = vi.fn().mockResolvedValue(undefined);
  const now = vi.fn().mockReturnValue(NOW);
  const service = createPublicBookingService({
    repository: repository as unknown as PublicBookingRepository,
    phoneVerification: verifiedPhonePort(),
    depositProofs: { upload, destroy, folder: "test" },
    readDepositProof,
    now,
    recordNotice,
    notifyBarber,
  });
  return {
    service,
    repository,
    row,
    upload,
    destroy,
    readDepositProof,
    record,
    recordLate,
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
  "stages a magic-byte image before asking the repository to record it, then notifies (%s)",
  async (file, mime) => {
    const {
      service,
      repository,
      upload,
      record,
      destroy,
      recordNotice,
      notifyBarber,
    } = createTestService();
    const notice = {
      title: "Nueva seña",
      body: "Ana mandó el comprobante de la seña del lun 9/11 10:00. Revisá que te haya llegado.",
      url: "/agenda?fecha=2026-11-09",
    };

    expect(await service.uploadDepositProof(TOKEN, file)).toEqual({ ok: true });

    expect(repository.findByToken).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(repository.withDepositProofSlot).not.toHaveBeenCalled();
    expect(repository.findByToken.mock.invocationCallOrder[0]).toBeLessThan(
      upload.mock.invocationCallOrder[0] ?? 0,
    );
    expect(upload).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(PUBLIC_ID_PATTERN),
      await file.arrayBuffer(),
      mime,
    );
    expect(record).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      upload.mock.calls[0]?.[0],
    );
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

it("uploads real PDF bytes as a private PDF-marked asset, not by declared MIME type", async () => {
  const { service, upload, record } = createTestService();
  const pdf = new Blob(["%PDF-1.7\n"], { type: "application/octet-stream" });
  await expect(service.uploadDepositProof(TOKEN, pdf)).resolves.toEqual({
    ok: true,
  });
  expect(upload).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/\/[a-f0-9]{32}-pdf$/),
    await pdf.arrayBuffer(),
    "application/pdf",
  );
  expect(record).toHaveBeenCalledExactlyOnceWith(
    SCOPE,
    upload.mock.calls[0]?.[0],
  );
});

it("opens only the stored receipt of the token, without exposing asset metadata", async () => {
  const { service, repository, row, readDepositProof } = createTestService();
  const body = new Response("private bytes").body;
  readDepositProof.mockResolvedValue({ body, contentType: "application/pdf" });
  repository.findByToken
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(row)
    .mockResolvedValueOnce({
      ...row,
      booking: { ...booking, depositProofPublicId: "private-pdf" },
    });
  await expect(service.openDepositProof("not-a-token")).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  await expect(service.openDepositProof(TOKEN)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(readDepositProof).not.toHaveBeenCalled();
  await expect(service.openDepositProof(TOKEN)).resolves.toEqual({
    body,
    contentType: "application/pdf",
  });
  expect(readDepositProof).toHaveBeenCalledExactlyOnceWith("private-pdf");
});

it.each([
  [
    image([1, 2, 3], "application/pdf"),
    "Elegí un archivo JPG, PNG, WebP o PDF.",
  ],
  [
    new Blob(["\x00\x00\x00\x14ftypheic"]),
    "El formato HEIC no es compatible. Elegí un archivo JPG, PNG, WebP o PDF.",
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

it.each([{ status: "confirmed", holdExpiresAt: null }] as const)(
  "does not write Cloudinary for a booking that is no longer live and pending (%s)",
  async (state) => {
    const {
      service,
      repository,
      row,
      upload,
      record,
      destroy,
      recordNotice,
      notifyBarber,
    } = createTestService();
    repository.findByToken.mockResolvedValueOnce({
      ...row,
      booking: { ...booking, ...state },
    });

    await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject(
      {
        code: "PRECONDITION_FAILED",
        message: "Este turno ya no admite comprobantes.",
      },
    );
    expect(repository.findByToken).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(repository.withDepositProofSlot).not.toHaveBeenCalled();
    for (const mock of [upload, record, destroy, recordNotice, notifyBarber])
      expect(mock).not.toHaveBeenCalled();
  },
);

it("destroys the just-uploaded asset if both guarded updates miss", async () => {
  const {
    service,
    upload,
    record,
    recordLate,
    destroy,
    recordNotice,
    notifyBarber,
  } = createTestService();
  record.mockResolvedValueOnce(null);

  await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
    message: "Este turno ya no admite comprobantes.",
  });
  expect(upload).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(PUBLIC_ID_PATTERN),
    await jpeg.arrayBuffer(),
    "image/jpeg",
  );
  const id = upload.mock.calls[0]?.[0];
  expect(record).toHaveBeenCalledExactlyOnceWith(SCOPE, id);
  expect(recordLate).toHaveBeenCalledExactlyOnceWith(SCOPE, id, 2);
  expect(destroy).toHaveBeenCalledExactlyOnceWith(id);
  expect(record.mock.invocationCallOrder[0]).toBeLessThan(
    destroy.mock.invocationCallOrder[0] ?? 0,
  );
  expect(recordNotice).not.toHaveBeenCalled();
  expect(notifyBarber).not.toHaveBeenCalled();
});

it.each([
  [
    "expired",
    "reactivated",
    "Juli mandó la seña tarde, el turno sigue en pie, validala",
  ],
  [
    "pending_deposit",
    "taken",
    "Juli transfirió la seña tarde y el lugar ya estaba ocupado",
  ],
] as const)(
  "accepts a late %s hold as %s before start",
  async (status, outcome, body) => {
    const {
      service,
      repository,
      row,
      record,
      recordLate,
      upload,
      notifyBarber,
      recordNotice,
    } = createTestService();
    repository.findByToken.mockResolvedValueOnce({
      ...row,
      booking: { ...booking, status, holdExpiresAt: NOW, clientName: "Juli" },
    });
    recordLate.mockResolvedValueOnce({ previousPublicId: null, outcome });
    if (status === "pending_deposit") record.mockResolvedValueOnce(null);

    await expect(service.uploadDepositProof(TOKEN, jpeg)).resolves.toEqual({
      ok: true,
      outcome,
    });
    expect(record).toHaveBeenCalledTimes(status === "pending_deposit" ? 1 : 0);
    expect(recordLate).toHaveBeenCalledExactlyOnceWith(
      SCOPE,
      upload.mock.calls[0]?.[0],
      2,
    );
    expect(notifyBarber.mock.calls[0]?.at(-1)).toMatchObject({ body });
    expect(recordNotice.mock.calls[0]?.at(-1)).toMatchObject({ body });
  },
);

it("replaces an already uploaded late proof while the reactivated booking is pending", async () => {
  const { service, repository, row, upload, record, destroy } =
    createTestService();
  repository.findByToken.mockResolvedValue({
    ...row,
    booking: {
      ...booking,
      holdExpiresAt: null,
      lateProof: true,
      depositProofUploadedAt: NOW,
      depositProofPublicId: "old-late-proof",
    },
  });
  record.mockResolvedValueOnce({ previousPublicId: "old-late-proof" });

  await expect(service.uploadDepositProof(TOKEN, jpeg)).resolves.toEqual({
    ok: true,
  });
  expect(record).toHaveBeenCalledWith(SCOPE, upload.mock.calls[0]?.[0]);
  expect(destroy).toHaveBeenCalledExactlyOnceWith("old-late-proof");
});

it.each([
  ["expired", "taken"],
  ["confirmed", "reactivated"],
] as const)(
  "replays an already committed %s late receipt without writing again",
  async (status, outcome) => {
    const {
      service,
      repository,
      row,
      upload,
      record,
      recordLate,
      notifyBarber,
      recordNotice,
    } = createTestService();
    repository.findByToken.mockResolvedValueOnce({
      ...row,
      booking: {
        ...booking,
        status,
        startsAt: NOW,
        depositProofUploadedAt: NOW,
        lateProof: true,
      },
    });
    await expect(service.uploadDepositProof(TOKEN, jpeg)).resolves.toEqual({
      ok: true,
      outcome,
    });
    for (const mock of [upload, record, recordLate, notifyBarber, recordNotice])
      expect(mock).not.toHaveBeenCalled();
  },
);

it("refuses to replace a late proof once its pending booking starts", async () => {
  const { service, repository, row, upload } = createTestService();
  repository.findByToken.mockResolvedValueOnce({
    ...row,
    booking: {
      ...booking,
      startsAt: NOW,
      depositProofUploadedAt: NOW,
      lateProof: true,
    },
  });
  await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
  });
  expect(upload).not.toHaveBeenCalled();
});

it("cleans only its own staged asset and replays a concurrent late receipt after the write misses", async () => {
  const {
    service,
    repository,
    row,
    record,
    recordLate,
    upload,
    destroy,
    notifyBarber,
  } = createTestService();
  repository.findByToken.mockResolvedValueOnce(row).mockResolvedValueOnce({
    ...row,
    booking: { ...booking, lateProof: true, depositProofUploadedAt: NOW },
  });
  record.mockResolvedValueOnce(null);
  await expect(service.uploadDepositProof(TOKEN, jpeg)).resolves.toEqual({
    ok: true,
    outcome: "reactivated",
  });
  expect(recordLate).toHaveBeenCalledOnce();
  expect(destroy).toHaveBeenCalledExactlyOnceWith(upload.mock.calls[0]?.[0]);
  expect(notifyBarber).not.toHaveBeenCalled();
});

it("keeps a receipt whose upload crossed the appointment start for follow-up", async () => {
  const {
    service,
    repository,
    row,
    upload,
    destroy,
    recordLate,
    notifyBarber,
  } = createTestService();
  repository.findByToken.mockResolvedValueOnce({
    ...row,
    booking: { ...booking, status: "expired", holdExpiresAt: NOW },
  });
  recordLate.mockResolvedValueOnce({
    previousPublicId: null,
    outcome: "started",
  });

  await expect(service.uploadDepositProof(TOKEN, jpeg)).resolves.toEqual({
    ok: true,
    outcome: "follow_up",
  });

  expect(upload).toHaveBeenCalledOnce();
  expect(destroy).not.toHaveBeenCalled();
  expect(notifyBarber).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    expect.objectContaining({
      title: "Seña tardía",
      body: expect.stringContaining("cuando el turno ya había empezado"),
    }),
  );
});

it("refuses an expired booking at its start without staging an asset", async () => {
  const { service, repository, row, upload } = createTestService();
  repository.findByToken.mockResolvedValueOnce({
    ...row,
    booking: {
      ...booking,
      status: "expired",
      startsAt: NOW,
      holdExpiresAt: NOW,
    },
  });
  await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
    message: "El turno ya empezó y no admite comprobantes.",
  });
  expect(upload).not.toHaveBeenCalled();
});

it("switches to the replacement booking's canonical ID before removing its moved proof", async () => {
  const {
    service,
    repository,
    row,
    upload,
    record,
    destroy,
    recordNotice,
    notifyBarber,
  } = createTestService();
  const previousId = "test/deposit-proofs/account/previous";
  const replacementId = "replacement-booking";
  repository.findByToken.mockResolvedValueOnce({
    ...row,
    booking: {
      ...booking,
      id: replacementId,
      holdExpiresAt: null,
      depositProofPublicId: previousId,
    },
  });
  record.mockImplementationOnce(async () => {
    await Promise.resolve();
    expect(destroy).not.toHaveBeenCalled();
    return { previousPublicId: previousId };
  });

  expect(await service.uploadDepositProof(TOKEN, jpeg)).toEqual({ ok: true });
  expect(upload).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(
      /^test\/deposit-proofs\/account\/replacement-booking\/[a-f0-9]{32}$/,
    ),
    await jpeg.arrayBuffer(),
    "image/jpeg",
  );
  expect(record).toHaveBeenCalledExactlyOnceWith(
    { ...SCOPE, id: replacementId },
    upload.mock.calls[0]?.[0],
  );
  expect(destroy).toHaveBeenCalledExactlyOnceWith(previousId);
  expect(recordNotice).toHaveBeenCalledOnce();
  expect(notifyBarber).toHaveBeenCalledOnce();
});

it("uploads a different ID on every attempt and succeeds even when notice delivery fails", async () => {
  const { service, upload, record, destroy, recordNotice, notifyBarber } =
    createTestService();
  expect(await service.uploadDepositProof(TOKEN, jpeg)).toEqual({ ok: true });
  const firstId = upload.mock.calls[0]?.[0];
  if (!firstId) throw new Error("Expected a first upload");
  record.mockResolvedValueOnce({ previousPublicId: firstId });
  recordNotice.mockRejectedValueOnce(new Error("history unavailable"));
  notifyBarber.mockRejectedValueOnce(new Error("push unavailable"));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    expect(await service.uploadDepositProof(TOKEN, jpeg)).toEqual({ ok: true });
    expect(upload).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(PUBLIC_ID_PATTERN),
      await jpeg.arrayBuffer(),
      "image/jpeg",
    );
    const secondId = upload.mock.calls[1]?.[0];
    expect(secondId).not.toBe(firstId);
    expect(record).toHaveBeenNthCalledWith(2, SCOPE, secondId);
    expect(destroy).toHaveBeenCalledExactlyOnceWith(firstId);
    expect(recordNotice).toHaveBeenCalledTimes(2);
    expect(notifyBarber).toHaveBeenCalledTimes(2);
  } finally {
    log.mockRestore();
  }
});

it.each(["miss", "replacement"] as const)(
  "logs the public ID when asset cleanup fails after a %s",
  async (scenario) => {
    const { service, upload, record, destroy } = createTestService();
    const previousId = "test/deposit-proofs/account/booking/previous";
    record.mockResolvedValueOnce(
      scenario === "miss" ? null : { previousPublicId: previousId },
    );
    destroy.mockRejectedValueOnce(new Error("storage unavailable"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const result = service.uploadDepositProof(TOKEN, jpeg);
      if (scenario === "miss") {
        await expect(result).rejects.toMatchObject({
          code: "PRECONDITION_FAILED",
        });
      } else {
        await expect(result).resolves.toEqual({ ok: true });
      }
      const failedId =
        scenario === "miss" ? upload.mock.calls[0]?.[0] : previousId;
      expect(destroy).toHaveBeenCalledExactlyOnceWith(failedId);
      expect(log).toHaveBeenCalledExactlyOnceWith(
        "Deposit proof asset cleanup failed",
        { publicId: failedId },
      );
    } finally {
      log.mockRestore();
    }
  },
);

it("keeps the new asset if the record outcome is unknown", async () => {
  const { service, upload, record, destroy, recordNotice } =
    createTestService();
  const error = new Error("connection lost");
  record.mockRejectedValueOnce(error);

  await expect(service.uploadDepositProof(TOKEN, jpeg)).rejects.toBe(error);
  expect(upload).toHaveBeenCalledOnce();
  expect(destroy).not.toHaveBeenCalled();
  expect(recordNotice).not.toHaveBeenCalled();
});
