"use client";

import { useState } from "react";

import { toast } from "@acme/ui/toast";

import type { SignedUpload } from "./cloudinary-upload";
import { imageProblem, notAnImage, uploadSigned } from "./cloudinary-upload";
import { shrinkImage } from "./shrink-image";

export type UploadStatus = "idle" | "uploading" | "error";

/**
 * Upload state for any picker: validates the file, shrinks it in the browser,
 * asks the server for a signature, uploads to Cloudinary and reports the
 * public id. The UI is the
 * caller's; failures are toasted here so every picker says the same thing.
 */
export function useSignedUpload(options: {
  sign: () => Promise<SignedUpload>;
  onUploaded: (publicId: string) => void;
}) {
  const [status, setStatus] = useState<UploadStatus>("idle");
  const [lastFile, setLastFile] = useState<File | null>(null);

  const run = async (file: File) => {
    setStatus("uploading");
    const shrunk = await shrinkImage(file);
    // Only a photo the browser could not shrink can still be too heavy.
    const problem = imageProblem(shrunk);
    if (problem) {
      setStatus("idle");
      toast.error(problem);
      return;
    }
    try {
      const publicId = await uploadSigned(shrunk, await options.sign());
      setStatus("idle");
      options.onUploaded(publicId);
    } catch {
      setStatus("error");
      toast.error("No pudimos subir la foto. Probá de nuevo.");
    }
  };

  /** Validates and uploads; returns false (with a toast) when the file is not an image. */
  const upload = (file: File): boolean => {
    const problem = notAnImage(file);
    if (problem) {
      toast.error(problem);
      return false;
    }
    setLastFile(file);
    void run(file);
    return true;
  };

  /** Uploads the last accepted file again (after an error). */
  const retry = () => {
    if (lastFile) void run(lastFile);
  };

  return { status, upload, retry, canRetry: status === "error" && !!lastFile };
}
