import { db } from "@acme/db/client";

import { cloudinaryDepositProofs } from "../../lib/cloudinary-deposit-proofs";
import { createDepositProofPruneRepository } from "./prune-deposit-proofs.repository";
import { createDepositProofPruner } from "./prune-deposit-proofs.service";

export const pruneDepositProofs = createDepositProofPruner({
  repository: createDepositProofPruneRepository(db),
  proofs: cloudinaryDepositProofs,
});
