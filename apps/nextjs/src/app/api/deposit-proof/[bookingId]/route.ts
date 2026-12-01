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
    // The card's revision: a receipt replaced since then answers 404, not the new file.
    const revision = new URL(request.url).searchParams.get("revision") ?? "";
    const ctx = await createTRPCClerkContext(request.headers);
    return depositProofDownload(
      await openDepositProof(ctx, bookingId, revision),
    );
  } catch (error) {
    return depositProofDownloadFailed(error);
  }
}
