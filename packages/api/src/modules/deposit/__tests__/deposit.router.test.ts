import { beforeEach, expect, it, vi } from "vitest";

import type { TRPCContext } from "../../../trpc";
import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createDepositRouter, openDepositProof } from "../deposit.router";

const service = vi.hoisted(() => ({
  pendingDeposits: vi.fn(),
  approveDeposit: vi.fn(),
  payAtVenue: vi.fn(),
  rejectDeposit: vi.fn(),
  resolveLateDeposit: vi.fn(),
  openProof: vi.fn(),
}));
const findContextByClerkUserId = vi.hoisted(() => vi.fn());

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: () => ({ findContextByClerkUserId }),
}));
vi.mock("../deposit.service", () => ({ createDepositService: () => service }));
vi.mock("../../waitlist/waitlist.router", () => ({ waitlistHooks: {} }));

const as = callerAs("deposit", createDepositRouter());
const bookingId = "123e4567-e89b-42d3-a456-426614174000";
const receiptRevision = "a".repeat(32);
const scope = { accountId: "acc_1", professionalId: "pro_1" };
const access = { kind: "individual" };

beforeEach(() => {
  vi.clearAllMocks();
  findContextByClerkUserId.mockResolvedValue(professionalContext);
});

it("delegates all professional procedures with context IDs, not input", async () => {
  const caller = as("owner");
  await caller.pendingDeposits();
  await caller.approveDeposit({
    bookingId,
    receiptRevision,
    accountId: "foreign",
  });
  await caller.payAtVenue({
    bookingId,
    receiptRevision,
    professionalId: "foreign",
  });
  await caller.rejectDeposit({
    bookingId,
    receiptRevision,
    professionalId: "foreign",
    reason: "not_received",
  });
  await caller.resolveLateDeposit({ bookingId, accountId: "foreign" });
  expect(service.pendingDeposits).toHaveBeenCalledWith(scope, access, "owner");
  expect(service.approveDeposit).toHaveBeenCalledWith(
    scope,
    access,
    bookingId,
    receiptRevision,
  );
  expect(service.payAtVenue).toHaveBeenCalledWith(
    scope,
    access,
    bookingId,
    receiptRevision,
  );
  expect(service.resolveLateDeposit).toHaveBeenCalledWith(
    scope,
    access,
    bookingId,
  );
  expect(service.rejectDeposit).toHaveBeenCalledWith(
    scope,
    access,
    bookingId,
    "not_received",
    receiptRevision,
  );
});

it("rejects a made-up reason and requires a signed-in professional", async () => {
  await expect(
    as("owner").rejectDeposit({
      bookingId,
      receiptRevision,
      reason: "unknown",
    }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  await expect(as(null).pendingDeposits()).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
  expect(service.rejectDeposit).not.toHaveBeenCalled();
  expect(service.pendingDeposits).not.toHaveBeenCalled();
});

it("requires a receipt revision for every decision on a pending deposit", async () => {
  const caller = as("owner");
  await expect(caller.approveDeposit({ bookingId })).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
  await expect(caller.payAtVenue({ bookingId })).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
  await expect(
    caller.rejectDeposit({ bookingId, reason: "other" }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(service.approveDeposit).not.toHaveBeenCalled();
  expect(service.payAtVenue).not.toHaveBeenCalled();
  expect(service.rejectDeposit).not.toHaveBeenCalled();
});

it("keeps receipt bytes out of the app router but uses the same Clerk scope", async () => {
  expect(createDepositRouter()).not.toHaveProperty("openProof");
  const receiptRevision = "b".repeat(32);
  await openDepositProof(
    { auth: { userId: "owner" }, db: {} } as TRPCContext,
    bookingId,
    receiptRevision,
  );
  expect(service.openProof).toHaveBeenCalledWith(
    scope,
    access,
    bookingId,
    receiptRevision,
  );
  await expect(
    openDepositProof(
      { auth: { userId: null }, db: {} } as TRPCContext,
      bookingId,
      receiptRevision,
    ),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  // Without the revision the card showed, no receipt is served.
  await expect(
    openDepositProof(
      { auth: { userId: "owner" }, db: {} } as TRPCContext,
      bookingId,
      "",
    ),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(service.openProof).toHaveBeenCalledTimes(1);
});
