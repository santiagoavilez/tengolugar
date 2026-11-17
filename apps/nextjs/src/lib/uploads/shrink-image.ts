/**
 * Shrinks a photo in the browser before the upload: a 48 MP phone photo
 * becomes a JPEG of at most 2000 px (well under 1 MB), so it uploads fast on
 * mobile data and never hits Cloudinary's file limit. Never throws: when the
 * browser cannot read the file (HEIC on desktop Chrome) it returns the
 * original, and Cloudinary's signed resize still caps what is stored.
 */

/** Same cap as the signed incoming transformation (`photo-upload.ts`). */
export const MAX_SIDE = 2000;
const JPEG_QUALITY = 0.85;

interface Decoded {
  width: number;
  height: number;
  close: () => void;
}

export interface ShrinkDeps<T extends Decoded> {
  decode: (file: File) => Promise<T>;
  encode: (image: T, width: number, height: number) => Promise<Blob>;
}

const browserDeps: ShrinkDeps<ImageBitmap> = {
  // from-image: honor the phone's EXIF rotation.
  decode: (file) => createImageBitmap(file, { imageOrientation: "from-image" }),
  encode: (image, width, height) =>
    new Promise((resolve, reject) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return reject(new Error("No 2D canvas"));
      // JPEG has no transparency: a transparent PNG gets white, not black.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("No JPEG"))),
        "image/jpeg",
        JPEG_QUALITY,
      );
    }),
};

export async function shrinkImage<T extends Decoded>(
  file: File,
  deps: ShrinkDeps<T> = browserDeps as unknown as ShrinkDeps<T>,
): Promise<File> {
  let image: T | undefined;
  try {
    image = await deps.decode(file);
    const scale = MAX_SIDE / Math.max(image.width, image.height);
    if (scale >= 1) return file;
    const blob = await deps.encode(
      image,
      Math.round(image.width * scale),
      Math.round(image.height * scale),
    );
    const name = file.name.replace(/\.[^.]*$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    return file;
  } finally {
    image?.close();
  }
}
