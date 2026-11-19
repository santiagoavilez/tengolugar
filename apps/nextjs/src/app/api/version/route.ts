import { env } from "~/env";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { v: env.VERCEL_DEPLOYMENT_ID ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
