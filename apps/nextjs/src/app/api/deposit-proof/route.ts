import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";

import { checkDepositProofRateLimit, uploadDepositProof } from "@acme/api";
import { PublicBookingTokenSchema } from "@acme/db";

export const runtime = "nodejs";

const MAX_FILE_BYTES = 4 * 1024 * 1024;
// Leave room for multipart headers and the booking token.
const MAX_MULTIPART_BYTES = MAX_FILE_BYTES + 64 * 1024;
const OVERSIZE = Symbol();
const OVERSIZE_MESSAGE = "El comprobante no puede superar los 4 MB.";

const errorResponse = (status: number, message: string) =>
  Response.json({ message }, { status });

async function boundedFormData(
  request: Request,
): Promise<FormData | typeof OVERSIZE | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const parts: BlobPart[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_MULTIPART_BYTES) {
        void reader.cancel().catch(() => undefined);
        return OVERSIZE;
      }
      parts.push(new Uint8Array(chunk.value));
    }
    // Parse only after the complete body has passed the byte budget.
    const contentType = request.headers.get("content-type");
    if (!contentType) return null;
    return await new Response(new Blob(parts), {
      headers: { "Content-Type": contentType },
    }).formData();
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  try {
    await checkDepositProofRateLimit(request.headers);
    const length = request.headers.get("content-length");
    if (
      length !== null &&
      (!/^\d+$/u.test(length) || Number(length) > MAX_MULTIPART_BYTES)
    )
      return errorResponse(413, OVERSIZE_MESSAGE);

    const form = await boundedFormData(request);
    if (form === OVERSIZE) return errorResponse(413, OVERSIZE_MESSAGE);
    const token = PublicBookingTokenSchema.safeParse({
      token: form?.get("token"),
    });
    if (!token.success)
      return errorResponse(400, "El enlace del turno no es válido.");
    const file = form?.get("file");
    if (!(file instanceof Blob))
      return errorResponse(400, "Elegí un comprobante para subir.");
    if (file.size > MAX_FILE_BYTES) return errorResponse(413, OVERSIZE_MESSAGE);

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
