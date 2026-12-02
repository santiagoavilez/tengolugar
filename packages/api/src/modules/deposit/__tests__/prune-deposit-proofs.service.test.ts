import { expect, it, vi } from "vitest";

import type { DepositProofPruneRepository } from "../prune-deposit-proofs.repository";
import type { DepositProofPrunePort } from "../prune-deposit-proofs.service";
import { createDepositProofPruner } from "../prune-deposit-proofs.service";

const now = new Date("2026-11-29T12:00:00Z");
const cutoff = new Date("2026-10-30T12:00:00Z");

function setup() {
  const repository = {
    findExpiredProofs: vi
      .fn<DepositProofPruneRepository["findExpiredProofs"]>()
      .mockResolvedValue([]),
    findReferencedProofs: vi
      .fn<DepositProofPruneRepository["findReferencedProofs"]>()
      .mockResolvedValue([]),
    clearGoneProofs: vi.fn<DepositProofPruneRepository["clearGoneProofs"]>(),
  };
  const proofs = {
    listOldProofs: vi
      .fn<DepositProofPrunePort["listOldProofs"]>()
      .mockResolvedValue([]),
    deleteResources: vi.fn<DepositProofPrunePort["deleteResources"]>(),
  };
  const log = vi.fn();
  const prune = createDepositProofPruner({
    repository,
    proofs,
    now: () => now,
    log,
  });
  return { repository, proofs, log, prune };
}

it("uses a 30-day cutoff, clears only gone IDs under their own account, and retries failures later", async () => {
  const { repository, proofs, log, prune } = setup();
  repository.findExpiredProofs.mockResolvedValue([
    { accountId: "a", publicId: "gone" },
    { accountId: "b", publicId: "already-gone" },
    { accountId: "b", publicId: "failed" },
  ]);
  proofs.deleteResources.mockResolvedValue({
    gone: "deleted",
    "already-gone": "not_found",
    failed: "error",
  });
  repository.clearGoneProofs.mockResolvedValue(1);

  await expect(prune()).resolves.toEqual({
    candidates: 3,
    deleted: 2,
    cleared: 2,
    failed: 1,
  });
  expect(repository.findExpiredProofs).toHaveBeenCalledWith(cutoff, 500);
  expect(proofs.deleteResources).toHaveBeenCalledWith([
    "gone",
    "already-gone",
    "failed",
  ]);
  expect(repository.clearGoneProofs.mock.calls).toEqual([
    ["a", ["gone"]],
    ["b", ["already-gone"]],
  ]);
  expect(log).toHaveBeenCalled();
});

it("uses 100-ID batches and continues after a provider batch throws", async () => {
  const { repository, proofs, prune, log } = setup();
  const rows = Array.from({ length: 101 }, (_, index) => ({
    accountId: "a",
    publicId: String(index),
  }));
  repository.findExpiredProofs.mockResolvedValue(rows);
  proofs.deleteResources
    .mockRejectedValueOnce(new Error("provider down"))
    .mockResolvedValueOnce({ "100": "deleted" });
  repository.clearGoneProofs.mockResolvedValue(1);

  await expect(prune()).resolves.toEqual({
    candidates: 101,
    deleted: 1,
    cleared: 1,
    failed: 100,
  });
  expect(proofs.deleteResources).toHaveBeenNthCalledWith(
    1,
    rows.slice(0, 100).map(({ publicId }) => publicId),
  );
  expect(proofs.deleteResources).toHaveBeenNthCalledWith(2, ["100"]);
  expect(repository.clearGoneProofs.mock.calls).toEqual([["a", ["100"]]]);
  expect(log).toHaveBeenCalledTimes(1);
});

it("checks all booking references before deleting an old orphan", async () => {
  const { repository, proofs, prune } = setup();
  proofs.listOldProofs.mockResolvedValue(["moved", "orphan"]);
  repository.findReferencedProofs.mockResolvedValue(["moved"]);
  proofs.deleteResources.mockResolvedValue({ orphan: "deleted" });

  await expect(prune()).resolves.toEqual({
    candidates: 1,
    deleted: 1,
    cleared: 0,
    failed: 0,
  });
  expect(proofs.listOldProofs).toHaveBeenCalledWith(cutoff, 500);
  expect(repository.findReferencedProofs).toHaveBeenCalledWith([
    "moved",
    "orphan",
  ]);
  expect(proofs.deleteResources.mock.calls).toEqual([[["orphan"]]]);
  expect(repository.clearGoneProofs).not.toHaveBeenCalled();
});
