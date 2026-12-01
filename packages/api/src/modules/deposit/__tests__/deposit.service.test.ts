import { describe, expect, it, vi } from "vitest";

import type { DepositRepository } from "../deposit.repository";
import { createDepositService } from "../deposit.service";

const now = new Date("2026-11-29T00:00:00Z");
const scope = { accountId: "own", professionalId: "pro" };
const access = { kind: "individual" } as const;
const revision = "a".repeat(32);
const resolved = {
  id: "id",
  kind: "appointment",
  startsAt: now,
  clientPhone: "5491112345678",
} as const;

function createTestService() {
  const repository = {
    listPending: vi.fn<DepositRepository["listPending"]>(),
    resolve: vi.fn<DepositRepository["resolve"]>(),
    resolveLate: vi.fn<DepositRepository["resolveLate"]>(),
    findProof: vi.fn<DepositRepository["findProof"]>(),
  };
  const onCancelled = vi.fn();
  const findState = vi.fn().mockResolvedValue({
    status: "pending_deposit",
    depositProofUploadedAt: now,
    holdExpiresAt: null,
  });
  const proofs = { read: vi.fn() };
  const service = createDepositService({
    repository: { ...repository, findState },
    onCancelled,
    proofs,
    now: () => now,
  });
  return { service, repository, onCancelled, proofs, findState };
}

describe("professional deposits", () => {
  it("lists scoped pending receipts without storage metadata", async () => {
    const { service, repository } = createTestService();
    repository.listPending.mockResolvedValue([
      {
        bookingId: "id",
        clientName: "Ana",
        clientPhone: "123",
        service: "Corte",
        startsAt: now,
        amount: 2000,
        uploadedAt: now,
        receiptRevision: revision,
        lateReason: null,
        proofIsPdf: false,
      },
    ]);

    await expect(
      service.pendingDeposits(scope, access, "owner"),
    ).resolves.toEqual([
      {
        bookingId: "id",
        clientName: "Ana",
        clientPhone: "123",
        service: "Corte",
        startsAt: now,
        amount: 2000,
        uploadedAt: now,
        receiptRevision: revision,
        lateReason: null,
        proofIsPdf: false,
      },
    ]);
    expect(repository.listPending).toHaveBeenCalledWith(scope, now);
  });

  it("approves once without triggering cancellation hooks", async () => {
    const { service, repository, onCancelled } = createTestService();
    repository.resolve
      .mockResolvedValueOnce(resolved)
      .mockResolvedValueOnce(undefined);
    await expect(
      service.approveDeposit(scope, access, "id", revision),
    ).resolves.toEqual({
      id: "id",
      status: "confirmed",
    });
    expect(repository.resolve).toHaveBeenCalledWith(
      scope,
      "id",
      now,
      {
        status: "confirmed",
      },
      revision,
    );
    await expect(
      service.approveDeposit(scope, access, "id", revision),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: expect.stringContaining("El comprobante cambió"),
    });
    expect(onCancelled).not.toHaveBeenCalled();
  });

  it("uses the guarded confirmation path for paying everything at the venue", async () => {
    const { service, repository, onCancelled } = createTestService();
    repository.resolve
      .mockResolvedValueOnce(resolved)
      .mockResolvedValueOnce(undefined);
    await expect(
      service.payAtVenue(scope, access, "id", revision),
    ).resolves.toEqual({
      id: "id",
      status: "confirmed",
    });
    expect(repository.resolve).toHaveBeenCalledWith(
      scope,
      "id",
      now,
      {
        status: "confirmed",
        payAtVenue: true,
      },
      revision,
    );
    await expect(
      service.payAtVenue(scope, access, "id", revision),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(onCancelled).not.toHaveBeenCalled();
  });

  it.each(["expired", "pending_deposit"] as const)(
    "does not approve or reject a %s booking without a receipt",
    async (status) => {
      const { service, repository, findState } = createTestService();
      findState.mockResolvedValue({
        status,
        depositProofUploadedAt: null,
        holdExpiresAt:
          status === "expired" ? now : new Date(now.getTime() + 60_000),
      });
      repository.resolve.mockResolvedValue(resolved);
      await expect(
        service.approveDeposit(scope, access, "id", revision),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      await expect(
        service.rejectDeposit(scope, access, "id", "other", revision),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      expect(repository.resolve).not.toHaveBeenCalled();
    },
  );

  it("rejects once and runs the original cancellation hook only after the write", async () => {
    const { service, repository, onCancelled } = createTestService();
    repository.resolve
      .mockResolvedValueOnce(resolved)
      .mockResolvedValueOnce(undefined);
    await expect(
      service.rejectDeposit(scope, access, "id", "wrong_amount", revision),
    ).resolves.toEqual({
      id: "id",
      status: "cancelled",
    });
    expect(repository.resolve).toHaveBeenCalledWith(
      scope,
      "id",
      now,
      {
        status: "cancelled",
        reason: "wrong_amount",
      },
      revision,
    );
    expect(onCancelled).toHaveBeenCalledWith(scope, resolved);
    await expect(
      service.rejectDeposit(scope, access, "id", "other", revision),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: expect.stringContaining("El comprobante cambió"),
    });
    expect(onCancelled).toHaveBeenCalledTimes(1);
  });

  it("does not read Cloudinary for a missing or foreign proof", async () => {
    const { service, repository, proofs } = createTestService();
    repository.findProof.mockResolvedValue(undefined);
    await expect(
      service.openProof(scope, access, "foreign", revision),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(repository.findProof).toHaveBeenCalledWith(
      scope,
      "foreign",
      revision,
    );
    expect(proofs.read).not.toHaveBeenCalled();
  });

  it("returns only the stream and content type for an authorized proof", async () => {
    const { service, repository, proofs } = createTestService();
    const body = new ReadableStream();
    repository.findProof.mockResolvedValue({ publicId: "private" });
    proofs.read.mockResolvedValue({ body, contentType: "image/png" });
    await expect(
      service.openProof(scope, access, "id", revision),
    ).resolves.toEqual({
      body,
      contentType: "image/png",
    });
    expect(proofs.read).toHaveBeenCalledWith("private");
  });

  it("applies the owner-only shop policy before querying or mutating", async () => {
    const { service, repository, proofs } = createTestService();
    const member = { kind: "shop", orgRole: "org:member" } as const;
    for (const action of [
      () => service.pendingDeposits(scope, member, "member"),
      () => service.approveDeposit(scope, member, "id", revision),
      () => service.rejectDeposit(scope, member, "id", "other", revision),
      () => service.openProof(scope, member, "id", revision),
    ]) {
      await expect(action()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(repository.listPending).not.toHaveBeenCalled();
    expect(repository.resolve).not.toHaveBeenCalled();
    expect(repository.findProof).not.toHaveBeenCalled();
    expect(proofs.read).not.toHaveBeenCalled();
  });
});
