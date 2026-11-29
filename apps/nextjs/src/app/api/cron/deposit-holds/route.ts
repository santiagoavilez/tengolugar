import { runDepositHoldJob } from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });

  try {
    const counts = await runDepositHoldJob();
    console.info("cron deposit-holds", counts);
    return Response.json(counts);
  } catch {
    console.error("cron deposit-holds failed");
    return new Response(null, { status: 500 });
  }
}
