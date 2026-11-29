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
    if (operation === "upload") params.overwrite = "true";
    const body = new FormData();
    for (const [key, value] of Object.entries(params))
      body.append(key, String(value));
    if (file) body.append("file", file);
    body.append("api_key", apiKey);
    body.append("signature", signCloudinaryParams(params, apiSecret));

    try {
      const response = await doFetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/${operation}`,
        { method: "POST", body, signal: AbortSignal.timeout(7_000) },
      );
      if (!response.ok) throw unavailable();
      return (await response.json()) as {
        public_id?: string;
        result?: string;
      };
    } catch {
      throw unavailable();
    }
  };

  return {
    folder: deps.folder?.trim() ? deps.folder.trim() : "dev",
    async upload(publicId, bytes, mime) {
      const result = await request(
        "upload",
        publicId,
        new Blob([bytes], { type: mime }),
      );
      if (result.public_id !== publicId) throw unavailable();
    },
    async destroy(publicId) {
      const { result } = await request("destroy", publicId);
      if (result !== "ok" && result !== "not found") throw unavailable();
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
