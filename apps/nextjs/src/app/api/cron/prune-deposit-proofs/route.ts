import { pruneDepositProofs } from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });

  try {
    const summary = await pruneDepositProofs();
    console.info("cron prune-deposit-proofs", summary);
    return Response.json(summary);
  } catch {
    console.error("cron prune-deposit-proofs failed");
    return new Response(null, { status: 500 });
  }
}
