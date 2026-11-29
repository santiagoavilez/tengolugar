import type { DepositProofPruneRepository } from "./prune-deposit-proofs.repository";

export interface DepositProofPrunePort {
  deleteResources: (
    publicIds: string[],
  ) => Promise<Readonly<Record<string, string>>>;
  listOldProofs: (cutoff: Date, limit: number) => Promise<string[]>;
}

const MAX_PER_RUN = 500;
const BATCH_SIZE = 100;
const RETENTION_MS = 30 * 86_400_000;

interface Candidate {
  accountId: string | null;
  publicId: string;
}

export const createDepositProofPruner = ({
  repository,
  proofs,
  now = () => new Date(),
  log = (message: string, details?: object) => console.error(message, details),
}: {
  repository: DepositProofPruneRepository;
  proofs: DepositProofPrunePort;
  now?: () => Date;
  log?: (message: string, details?: object) => void;
}) => {
  const findOrphans = async (
    cutoff: Date,
    budget: number,
  ): Promise<Candidate[]> => {
    if (budget === 0) return [];
    // Oldest first, not the first lexicographic page (new assets can hide old ones).
    const discovered = await proofs
      .listOldProofs(cutoff, MAX_PER_RUN)
      .catch(() => {
        log("Deposit proof orphan search failed");
        return [];
      });
    if (discovered.length === 0) return [];
    const referenced = new Set(
      await repository.findReferencedProofs(discovered),
    );
    return discovered
      .filter((publicId) => !referenced.has(publicId))
      .slice(0, budget)
      .map((publicId) => ({ accountId: null, publicId }));
  };

  const deleteBatch = async (publicIds: string[]) => {
    try {
      const result = await proofs.deleteResources(publicIds);
      const gone = publicIds.filter(
        (id) => result[id] === "deleted" || result[id] === "not_found",
      );
      if (gone.length !== publicIds.length)
        log("Some deposit proofs could not be pruned", {
          failed: publicIds.length - gone.length,
        });
      return new Set(gone);
    } catch {
      log("Deposit proof prune batch failed", { failed: publicIds.length });
      return new Set<string>();
    }
  };

  const clearBatch = async (batch: Candidate[], gone: Set<string>) => {
    const byAccount = new Map<string, string[]>();
    for (const { accountId, publicId } of batch) {
      if (accountId === null || !gone.has(publicId)) continue;
      const ids = byAccount.get(accountId) ?? [];
      ids.push(publicId);
      byAccount.set(accountId, ids);
    }
    const cleared = await Promise.all(
      Array.from(byAccount, ([accountId, ids]) =>
        repository.clearGoneProofs(accountId, ids),
      ),
    );
    return cleared.reduce((sum, count) => sum + count, 0);
  };

  return async () => {
    const cutoff = new Date(now().getTime() - RETENTION_MS);
    const expired = await repository.findExpiredProofs(cutoff, MAX_PER_RUN);
    const candidates = [
      ...expired,
      ...(await findOrphans(cutoff, MAX_PER_RUN - expired.length)),
    ];
    let deleted = 0;
    let cleared = 0;
    let failed = 0;
    for (let offset = 0; offset < candidates.length; offset += BATCH_SIZE) {
      const batch = candidates.slice(offset, offset + BATCH_SIZE);
      const publicIds = [...new Set(batch.map(({ publicId }) => publicId))];
      const gone = await deleteBatch(publicIds);
      deleted += gone.size;
      failed += publicIds.length - gone.size;
      cleared += await clearBatch(batch, gone);
    }
    return { candidates: candidates.length, deleted, cleared, failed };
  };
};
