import {
  checkClientDepositProofRateLimit,
  openClientDepositProof,
} from "@acme/api";
import { PublicBookingTokenSchema } from "@acme/db";

import {
  depositProofDownload,
  depositProofDownloadFailed,
  unavailableDepositProof,
} from "../download-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await checkClientDepositProofRateLimit(request.headers);
    const token = PublicBookingTokenSchema.safeParse({
      token: new URL(request.url).searchParams.get("token"),
    });
    if (!token.success) return unavailableDepositProof(404);
    return depositProofDownload(await openClientDepositProof(token.data.token));
  } catch (error) {
    return depositProofDownloadFailed(error);
  }
}
