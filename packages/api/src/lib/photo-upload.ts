import { createHash, randomBytes } from "node:crypto";

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** What the service needs from photo storage (port; Cloudinary is the adapter). */
export interface PhotoUploadsPort {
  /** Every public id the user may attach starts with this. */
  prefixFor: (clerkUserId: string) => string;
  sign: (clerkUserId: string) => SignedPhotoUpload;
}

export interface SignedPhotoUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  allowedFormats: string;
  /** Folder shown in the Cloudinary console (dynamic-folder accounts). */
  assetFolder: string;
  publicId: string;
  signature: string;
}

// Browser uploads go straight to Cloudinary; the 5 MB size cap is enforced in
// the client only (signed params cannot cap the size), formats are signed.
const ALLOWED_FORMATS = "jpg,jpeg,png,webp,heic";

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
}): PhotoUploadsPort => {
  const now = deps.now ?? (() => Math.floor(Date.now() / 1000));
  const randomId = deps.randomId ?? (() => randomBytes(8).toString("hex"));
  const folder = (deps.folder ?? "").trim() || "dev";
  const prefixFor = (clerkUserId: string) =>
    `${folder}/professionals/${clerkUserId}/`;

  const sign = (clerkUserId: string): SignedPhotoUpload => {
    const { cloudName, apiKey, apiSecret } = deps.credentials();
    const timestamp = now();
    const assetFolder = prefixFor(clerkUserId).slice(0, -1);
    const publicId = `${prefixFor(clerkUserId)}${randomId()}`;
    const signature = signCloudinaryParams(
      {
        allowed_formats: ALLOWED_FORMATS,
        asset_folder: assetFolder,
        public_id: publicId,
        timestamp,
      },
      apiSecret,
    );
    return {
      cloudName,
      apiKey,
      timestamp,
      allowedFormats: ALLOWED_FORMATS,
      assetFolder,
      publicId,
      signature,
    };
  };

  return { prefixFor, sign };
};
