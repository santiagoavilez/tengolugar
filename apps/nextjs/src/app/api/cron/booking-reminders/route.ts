import { sendDueReminders } from "@acme/api";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cron-auth";

export const dynamic = "force-dynamic";

/** Daily (vercel.json): push the client's reminder of every booking tomorrow. */
export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"), env.CRON_SECRET))
    return new Response(null, { status: 401 });
  return Response.json(await sendDueReminders());
}
