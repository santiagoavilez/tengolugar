import { TRPCError } from "@trpc/server";

import { createTRPCClerkContext, openDepositProof } from "@acme/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

const errorStatus = (error: unknown) => {
  if (error instanceof TRPCError) {
    switch (error.code) {
      case "UNAUTHORIZED":
        return 401;
      case "BAD_REQUEST":
      case "NOT_FOUND":
      case "PRECONDITION_FAILED":
      case "FORBIDDEN":
        return 404;
      case "BAD_GATEWAY":
        return 502;
    }
  }
  console.error("deposit-proof: unexpected download failure");
  return 500;
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookingId: string }> },
) {
  try {
    const { bookingId } = await params;
    const ctx = await createTRPCClerkContext(request.headers);
    const { body, contentType } = await openDepositProof(ctx, bookingId);
    return new Response(body, {
      headers: { ...headers, "Content-Type": contentType },
    });
  } catch (error) {
    return new Response(null, { status: errorStatus(error), headers });
  }
}
