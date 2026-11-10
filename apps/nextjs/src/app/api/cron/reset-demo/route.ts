import { resetDemo } from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";

/**
 * Nightly at 04:00 Argentina (vercel.json): the demo barber back to a fresh
 * agenda. A no-op while DEMO_CLERK_USER_ID is unset.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });
  const summary = await resetDemo();
  console.info("cron reset-demo", JSON.stringify(summary));
  return Response.json(summary);
}
