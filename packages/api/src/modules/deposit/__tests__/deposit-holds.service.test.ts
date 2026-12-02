import { expect, it, vi } from "vitest";

import { createDepositHoldJob } from "../deposit-holds.service";

const NOW = new Date("2026-11-30T12:00:00Z");

it("still expires unpaid holds when push is not configured", async () => {
  const row = {
    id: "booking",
    accountId: "account",
    professionalId: "professional",
    status: "pending_deposit" as const,
    depositProofUploadedAt: null,
    holdExpiresAt: NOW,
    startsAt: new Date(NOW.getTime() + 60_000),
    token: "token",
    timezone: "America/Argentina/Buenos_Aires",
    businessName: "Estudio",
    professionalName: "Ana",
    device: null,
  };
  const repository = {
    listExpiring: vi.fn().mockResolvedValue([row]),
    listDue: vi.fn().mockResolvedValue([]),
    expire: vi.fn().mockResolvedValue({ awaitingReminder: false }),
    claimReminder: vi.fn(),
    findDevice: vi.fn(),
    dropDevice: vi.fn(),
  };

  const run = createDepositHoldJob({
    repository,
    sender: null,
    now: () => NOW,
  });
  expect(await run()).toMatchObject({
    expired: 1,
    expirySent: 0,
    remindersSent: 0,
  });
  expect(repository.expire).toHaveBeenCalledWith(row, NOW, "expired");
  expect(repository.listDue).not.toHaveBeenCalled();
});
