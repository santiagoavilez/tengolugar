import { TRPCError } from "@trpc/server";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export const unavailableDepositProof = (status: number) =>
  new Response(null, { status, headers });

export const depositProofDownload = ({
  body,
  contentType,
}: {
  body: ReadableStream<Uint8Array>;
  contentType: string;
}) =>
  new Response(body, {
    headers: {
      ...headers,
      "Content-Type": contentType,
      ...(contentType === "application/pdf"
        ? { "Content-Disposition": 'attachment; filename="comprobante.pdf"' }
        : {}),
    },
  });

export const depositProofDownloadFailed = (error: unknown) => {
  if (error instanceof TRPCError) {
    switch (error.code) {
      case "UNAUTHORIZED":
        return unavailableDepositProof(401);
      case "BAD_REQUEST":
      case "NOT_FOUND":
      case "PRECONDITION_FAILED":
      case "FORBIDDEN":
        return unavailableDepositProof(404);
      case "TOO_MANY_REQUESTS":
        return unavailableDepositProof(429);
      case "BAD_GATEWAY":
        return unavailableDepositProof(502);
      case "SERVICE_UNAVAILABLE":
        return unavailableDepositProof(503);
    }
  }
  console.error("deposit-proof: unexpected download failure");
  return unavailableDepositProof(500);
};
