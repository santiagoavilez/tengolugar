/**
 * Browser -> Cloudinary uploads with params signed by the server. No React and
 * no UI: any component (profile photo, gallery, a future one) builds on this
 * through `useSignedUpload`. The API secret never reaches the browser.
 */

/** What a server `sign*Upload` procedure returns (`PhotoUploadsPort.sign`). */
export interface SignedUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  allowedFormats: string;
  transformation: string;
  assetFolder: string;
  publicId: string;
  signature: string;
}

// An early, friendly answer: the server signs a resize Cloudinary applies before storing.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Why a picked file cannot be uploaded, in Spanish, or null when it can. */
export const imageProblem = (file: File): string | null => {
  if (!file.type.startsWith("image/"))
    return "Elegí una imagen (JPG, PNG o WebP).";
  if (file.size > MAX_IMAGE_BYTES)
    return "La foto pesa más de 5 MB. Elegí una más liviana.";
  return null;
};

/** Uploads one file with exactly the signed params; resolves to its public id. */
export const uploadSigned = async (
  file: File,
  signed: SignedUpload,
  fetchImpl: typeof fetch = fetch,
): Promise<string> => {
  const body = new FormData();
  body.append("file", file);
  body.append("api_key", signed.apiKey);
  body.append("timestamp", String(signed.timestamp));
  body.append("signature", signed.signature);
  body.append("public_id", signed.publicId);
  body.append("allowed_formats", signed.allowedFormats);
  body.append("transformation", signed.transformation);
  body.append("asset_folder", signed.assetFolder);
  const res = await fetchImpl(
    `https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`,
    { method: "POST", body },
  );
  if (!res.ok) throw new Error(`Cloudinary upload failed: ${res.status}`);
  const json = (await res.json()) as { public_id: string };
  return json.public_id;
};
