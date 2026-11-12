import { TRPCError } from "@trpc/server";

import { createPhotoUploads } from "./photo-upload";

// Env is read here, not in the Next app: this package has no access to `~/env`.
// One adapter for every router that uploads photos (profile, gallery).
export const cloudinaryPhotos = createPhotoUploads({
  folder: process.env.CLOUDINARY_FOLDER,
  credentials: () => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "La subida de fotos no está configurada",
      });
    return { cloudName, apiKey, apiSecret };
  },
});
