import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";

import type { DepositProofReaderPort } from "../modules/deposit/deposit.service";
import type { DepositProofPrunePort } from "../modules/deposit/prune-deposit-proofs.service";
import type { DepositProofStoragePort } from "../modules/public-booking/public-booking.service";
import type { CloudinaryCredentials } from "./photo-upload";
import { DEPOSIT_PROOF_PDF_SUFFIX } from "../modules/deposit/deposit-proof-file";
import { signCloudinaryParams } from "./photo-upload";

const unavailable = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "No pudimos subir el comprobante. Probá de nuevo.",
  });

const badGateway = () =>
  new TRPCError({
    code: "BAD_GATEWAY",
    message: "No pudimos cargar el comprobante. Probá de nuevo.",
  });

const READ_TIMEOUT_MS = 7_000;

const withBodyIdleDeadline = (body: ReadableStream<Uint8Array>) => {
  const reader = body.getReader();
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    clearTimeout(idleTimer);
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  };

  return new ReadableStream<Uint8Array>(
    {
      async pull(stream) {
        const fail = () => {
          console.error("Cloudinary deposit proof body failed");
          stream.error(badGateway());
          cancel();
        };
        idleTimer = setTimeout(fail, READ_TIMEOUT_MS);
        try {
          const chunk = await reader.read();
          if (cancelled) return;
          if (chunk.done) {
            stream.close();
            reader.releaseLock();
          } else {
            stream.enqueue(chunk.value);
          }
        } catch {
          if (!cancelled) fail();
        } finally {
          clearTimeout(idleTimer);
        }
      },
      cancel,
      // Do not prefetch: only pending downstream reads consume the idle budget.
    },
    { highWaterMark: 0 },
  );
};

interface CloudinaryAsset {
  public_id: string;
  type: string;
  resource_type: string;
  created_at: string;
}

export const createCloudinaryDepositProofs = (deps: {
  folder?: string;
  credentials: () => CloudinaryCredentials;
  now?: () => number;
  fetch?: typeof fetch;
}): DepositProofStoragePort &
  DepositProofReaderPort &
  DepositProofPrunePort => {
  const now = deps.now ?? (() => Math.floor(Date.now() / 1000));
  const doFetch = deps.fetch ?? fetch;
  const configuredFolder = deps.folder?.trim();
  const folder = configuredFolder === "" ? "dev" : (configuredFolder ?? "dev");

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

  const adminRequest = async (
    path: string,
    init: RequestInit,
  ): Promise<unknown> => {
    const { cloudName, apiKey, apiSecret } = deps.credentials();
    const response = await doFetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/resources/${path}`,
      {
        ...init,
        headers: {
          ...init.headers,
          Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
        },
        redirect: "error",
        signal: AbortSignal.timeout(7_000),
      },
    );
    if (!response.ok)
      throw new Error(`Cloudinary Admin API HTTP ${response.status}`);
    return response.json();
  };

  return {
    folder,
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
    async read(publicId) {
      try {
        const { cloudName, apiSecret } = deps.credentials();
        const isPdf = publicId.endsWith(DEPOSIT_PROOF_PDF_SUFFIX);
        const deliveryId = isPdf ? `${publicId}.pdf` : publicId;
        const path = deliveryId
          .split("/")
          .map(encodeURIComponent)
          .join("/")
          .replaceAll("%3A", ":");
        const signature = createHash("sha1")
          .update(path + apiSecret)
          .digest("base64url")
          .slice(0, 8);
        // As in Cloudinary's SDK, the default v1 folder marker is not signed.
        const url = `https://res.cloudinary.com/${cloudName}/image/authenticated/s--${signature}--/v1/${path}`;
        // Next.js honors cache here even though the Node fetch types omit it.
        const controller = new AbortController();
        const init: RequestInit & { cache: "no-store" } = {
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        };
        // Only bound the wait for headers; keep the accepted stream alive.
        const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
        let response: Response;
        try {
          response = await doFetch(url, init);
        } finally {
          clearTimeout(timer);
        }
        const mime = response.headers
          .get("content-type")
          ?.split(";")[0]
          ?.toLowerCase();
        if (
          !response.ok ||
          !response.body ||
          !mime ||
          !(isPdf
            ? mime === "application/pdf"
            : ["image/jpeg", "image/png", "image/webp"].includes(mime))
        ) {
          void response.body?.cancel().catch(() => undefined);
          throw badGateway();
        }
        return { body: withBodyIdleDeadline(response.body), contentType: mime };
      } catch {
        // Fetch failures may contain the signed download URL.
        console.error("Cloudinary deposit proof download failed");
        throw badGateway();
      }
    },
    async deleteResources(publicIds) {
      const body = new URLSearchParams({ invalidate: "true" });
      for (const id of publicIds) body.append("public_ids[]", id);
      const result = (await adminRequest("image/authenticated", {
        method: "DELETE",
        body,
      })) as { deleted?: Record<string, string> } | null;
      return result?.deleted ?? {};
    },
    async listOldProofs(cutoff, limit) {
      const prefix = `${folder}/deposit-proofs/`;
      const escaped = prefix.replace(/[!(){}[\]*^~?:\\=&><"\s]/gu, "\\$&");
      const publicIds = new Set<string>();
      let cursor: string | undefined;
      for (let page = 0; page < 3; page++) {
        const result = (await adminRequest("search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expression: `resource_type:image AND type:authenticated AND public_id:${escaped}* AND created_at<"${cutoff.toISOString()}"`,
            max_results: limit,
            sort_by: [{ created_at: "asc" }],
            next_cursor: cursor,
          }),
        })) as { resources: CloudinaryAsset[]; next_cursor?: string };
        for (const asset of result.resources)
          if (
            asset.type === "authenticated" &&
            asset.resource_type === "image" &&
            asset.public_id.startsWith(prefix) &&
            new Date(asset.created_at) < cutoff
          )
            publicIds.add(asset.public_id);
        if (!result.next_cursor || result.next_cursor === cursor) break;
        cursor = result.next_cursor;
      }
      return [...publicIds];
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
