import { createTRPCClerkContext, openDepositProof } from "@acme/api";

import {
  depositProofDownload,
  depositProofDownloadFailed,
} from "../download-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookingId: string }> },
) {
  try {
    const { bookingId } = await params;
    const ctx = await createTRPCClerkContext(request.headers);
    return depositProofDownload(await openDepositProof(ctx, bookingId));
  } catch (error) {
    return depositProofDownloadFailed(error);
  }
}
