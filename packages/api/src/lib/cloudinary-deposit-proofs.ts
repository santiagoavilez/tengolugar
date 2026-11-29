import { TRPCError } from "@trpc/server";

import type { DepositProofStoragePort } from "../modules/public-booking/public-booking.service";
import type { CloudinaryCredentials } from "./photo-upload";
import { signCloudinaryParams } from "./photo-upload";

const unavailable = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "No pudimos subir el comprobante. Probá de nuevo.",
  });

export const createCloudinaryDepositProofs = (deps: {
  folder?: string;
  credentials: () => CloudinaryCredentials;
  now?: () => number;
  fetch?: typeof fetch;
}): DepositProofStoragePort => {
  const now = deps.now ?? (() => Math.floor(Date.now() / 1000));
  const doFetch = deps.fetch ?? fetch;

  const request = async (
    operation: "upload" | "destroy",
    publicId: string,
    file?: Blob,
  ) => {
    const { cloudName, apiKey, apiSecret } = deps.credentials();
    const params: Record<string, string | number> = {
      public_id: publicId,
      type: "authenticated",
      invalidate: "true",
      timestamp: now(),
    };
    if (operation === "upload") params.overwrite = "false";
    const body = new FormData();
    for (const [key, value] of Object.entries(params))
      body.append(key, String(value));
    if (file) body.append("file", file);
    body.append("api_key", apiKey);
    const signature = signCloudinaryParams(params, apiSecret);
    body.append("signature", signature);

    const signal = AbortSignal.timeout(7_000);
    const failure = `Cloudinary deposit proof ${operation} failed`;
    let response: Response | undefined;
    let payload: {
      error?: { message?: unknown };
      public_id?: string;
      result?: string;
    } | null;
    try {
      response = await doFetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/${operation}`,
        { method: "POST", body, signal },
      );
      payload = (await response.json()) as typeof payload;
    } catch (error) {
      let kind = "network";
      if (
        signal.aborted ||
        (error instanceof Error && error.name === "TimeoutError")
      )
        kind = "timeout";
      else if (error instanceof SyntaxError) kind = "invalid response";
      console.error(failure, { status: response?.status, kind });
      throw unavailable();
    }

    if (!response.ok) {
      let message = payload?.error?.message;
      if (typeof message === "string") {
        // Cloudinary diagnostics can echo signed parameters.
        message = [apiSecret, apiKey, signature]
          .reduce(
            (safe, value) => safe.replaceAll(value, "[redacted]"),
            message,
          )
          .replace(/data:[^\s]+/gi, "[redacted]")
          .slice(0, 500);
      } else {
        message = undefined;
      }
      console.error(failure, { status: response.status, message });
      throw unavailable();
    }
    return payload ?? {};
  };

  return {
    folder: deps.folder?.trim() ? deps.folder.trim() : "dev",
    async upload(publicId, bytes, mime) {
      const result = await request(
        "upload",
        publicId,
        new Blob([bytes], { type: mime }),
      );
      if (result.public_id !== publicId) {
        console.error(
          "Cloudinary deposit proof upload returned an unexpected public ID",
        );
        throw unavailable();
      }
    },
    async destroy(publicId) {
      const { result } = await request("destroy", publicId);
      if (result !== "ok" && result !== "not found") {
        console.error(
          "Cloudinary deposit proof destroy returned an unexpected result",
        );
        throw unavailable();
      }
    },
  };
};

export const cloudinaryDepositProofs = createCloudinaryDepositProofs({
  folder: process.env.CLOUDINARY_FOLDER,
  credentials: () => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret)
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "La subida de comprobantes no está configurada.",
      });
    return { cloudName, apiKey, apiSecret };
  },
});
