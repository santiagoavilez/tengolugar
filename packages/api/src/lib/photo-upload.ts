import { createHash, randomBytes } from "node:crypto";

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** One folder per kind under the user's prefix, so the Media Library stays ordered. */
export type PhotoKind = "avatar" | "gallery";

/** What the service needs from photo storage (port; Cloudinary is the adapter). */
export interface PhotoUploadsPort {
  /** Every public id the user may attach starts with this. */
  prefixFor: (clerkUserId: string) => string;
  sign: (clerkUserId: string, kind: PhotoKind) => SignedPhotoUpload;
  /** Deletes a stored photo; resolves when it is gone (or was already gone). */
  destroy: (publicId: string) => Promise<void>;
}

/** Deletes a file already queued for deletion; false leaves it queued for the cron. */
export interface PhotoDeletionsPort {
  flush: (publicId: string) => Promise<boolean>;
}

export interface SignedPhotoUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  allowedFormats: string;
  /** Incoming transformation: Cloudinary applies it before storing the file. */
  transformation: string;
  /** Folder shown in the Cloudinary console (dynamic-folder accounts). */
  assetFolder: string;
  publicId: string;
  signature: string;
}

// Browser uploads go straight to Cloudinary. Signed params cannot cap the bytes
// of a request (the plan's file limit does), so the server signs what is
// stored: the format list and a resize applied before storing. The browser
// shrinks to the same size first, for speed; this is the guarantee.
const ALLOWED_FORMATS = "jpg,jpeg,png,webp,heic";
const MAX_STORED = "c_limit,h_2000,w_2000";

/**
 * A stored id belongs to `prefix` only with plain path segments: no `..`, `.`
 * or empty segment, and no `%` or backslash that a storage layer could decode into one.
 */
export const isUnderPrefix = (publicId: string, prefix: string) =>
  publicId.startsWith(prefix) &&
  !/[%\\]/.test(publicId) &&
  !publicId.split("/").some((s) => s === "" || s === "." || s === "..");

/** Cloudinary signed uploads: SHA-1 of "k=v&k=v" (sorted keys) + api secret. */
export const signCloudinaryParams = (
  params: Record<string, string | number>,
  apiSecret: string,
): string => {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1")
    .update(toSign + apiSecret)
    .digest("hex");
};

export const createPhotoUploads = (deps: {
  /** Environment folder ("dev" locally, "prod" in production); blank means "dev". */
  folder?: string;
  /** Lazy: throws a user-facing error when Cloudinary is not configured. */
  credentials: () => CloudinaryCredentials;
  now?: () => number;
  randomId?: () => string;
  fetch?: typeof fetch;
  destroyTimeoutMs?: number;
}): PhotoUploadsPort => {
  const now = deps.now ?? (() => Math.floor(Date.now() / 1000));
  const doFetch = deps.fetch ?? fetch;
  const destroyTimeoutMs = deps.destroyTimeoutMs ?? 5000;
  const randomId = deps.randomId ?? (() => randomBytes(8).toString("hex"));
  const folder = (deps.folder ?? "").trim() || "dev";
  const prefixFor = (clerkUserId: string) =>
    `${folder}/professionals/${clerkUserId}/`;

  const sign = (clerkUserId: string, kind: PhotoKind): SignedPhotoUpload => {
    const { cloudName, apiKey, apiSecret } = deps.credentials();
    const timestamp = now();
    const assetFolder = `${prefixFor(clerkUserId)}${kind}`;
    const publicId = `${assetFolder}/${randomId()}`;
    const signature = signCloudinaryParams(
      {
        allowed_formats: ALLOWED_FORMATS,
        asset_folder: assetFolder,
        public_id: publicId,
        timestamp,
        transformation: MAX_STORED,
      },
      apiSecret,
    );
    return {
      cloudName,
      apiKey,
      timestamp,
      allowedFormats: ALLOWED_FORMATS,
      transformation: MAX_STORED,
      assetFolder,
      publicId,
      signature,
    };
  };

  const destroy = async (publicId: string) => {
    const { cloudName, apiKey, apiSecret } = deps.credentials();
    const timestamp = now();
    // invalidate: also purge the CDN copy, or the old URL keeps serving for days.
    const params = { invalidate: "true", public_id: publicId, timestamp };
    const body = new FormData();
    body.append("public_id", publicId);
    body.append("invalidate", "true");
    body.append("timestamp", String(timestamp));
    body.append("api_key", apiKey);
    body.append("signature", signCloudinaryParams(params, apiSecret));
    const res = await doFetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`,
      // Bounded: callers await this after their own write is committed.
      {
        method: "POST",
        body,
        signal: AbortSignal.timeout(destroyTimeoutMs),
      },
    );
    const json = (await res.json().catch(() => ({}))) as { result?: string };
    if (!res.ok || (json.result !== "ok" && json.result !== "not found"))
      throw new Error(
        `Cloudinary destroy failed (${res.status}, ${json.result})`,
      );
  };

  return { prefixFor, sign, destroy };
};
