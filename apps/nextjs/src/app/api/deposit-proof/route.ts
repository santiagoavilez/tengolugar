import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

import { checkDepositProofRateLimit, uploadDepositProof } from "@acme/api";
import { PublicBookingTokenSchema } from "@acme/db";

export const runtime = "nodejs";

// Leave room for multipart headers and the booking token above the 4 MiB file cap.
const MAX_MULTIPART_BYTES = 4 * 1024 * 1024 + 64 * 1024;

const errorResponse = (status: number, message: string) =>
  Response.json({ message }, { status });

export async function POST(request: Request) {
  try {
    await checkDepositProofRateLimit(request.headers);
    const length = request.headers.get("content-length");
    if (
      length === null ||
      !/^\d+$/u.test(length) ||
      Number(length) > MAX_MULTIPART_BYTES
    )
      return errorResponse(413, "El comprobante no puede superar los 4 MB.");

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
    // The error or its cause may contain the booking token or upload contents.
    console.error("deposit-proof: unexpected upload failure");
    return errorResponse(
      500,
      "No pudimos subir el comprobante. Probá de nuevo.",
    );
  }
}
