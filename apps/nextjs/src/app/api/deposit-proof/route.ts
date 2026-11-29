import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

import { checkDepositProofRateLimit, uploadDepositProof } from "@acme/api";
import { PublicBookingTokenSchema } from "@acme/db";

export const runtime = "nodejs";

const errorResponse = (status: number, message: string) =>
  Response.json({ message }, { status });

export async function POST(request: Request) {
  try {
    await checkDepositProofRateLimit(request.headers);
    const form = await request.formData().catch(() => null);
    const token = PublicBookingTokenSchema.safeParse({
      token: form?.get("token"),
    });
    if (!token.success)
      return errorResponse(400, "El enlace del turno no es válido.");
    const file = form?.get("file");
    if (!(file instanceof Blob))
      return errorResponse(400, "Elegí un comprobante para subir.");

    return Response.json(await uploadDepositProof(token.data.token, file));
  } catch (error) {
    if (error instanceof TRPCError)
      return errorResponse(getHTTPStatusCodeFromError(error), error.message);
    return errorResponse(
      500,
      "No pudimos subir el comprobante. Probá de nuevo.",
    );
  }
}
