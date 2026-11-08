"use client";

import type { ChangeEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { CameraIcon } from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";

import { photoUrl } from "~/lib/cloudinary";

export interface SignedUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  allowedFormats: string;
  assetFolder: string;
  publicId: string;
  signature: string;
}

// Signed params cannot cap the size, so the limit lives here (and in Cloudinary's plan).
const MAX_BYTES = 5 * 1024 * 1024;

type Status = "idle" | "uploading" | "error";

/**
 * Photo picker: uploads straight from the browser to Cloudinary with params
 * signed by the server. Reports the resulting public id through `onUploaded`.
 */
export function PhotoUpload(props: {
  publicId: string | null;
  /** Public cloud name, used to show an already stored photo. */
  cloudName?: string;
  signUpload: () => Promise<SignedUpload>;
  onUploaded: (publicId: string) => void;
  error?: string;
  /** The parent is still handling the last upload (e.g. saving it). */
  disabled?: boolean;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const upload = async (chosen: File) => {
    setStatus("uploading");
    try {
      const signed = await props.signUpload();
      const body = new FormData();
      body.append("file", chosen);
      body.append("api_key", signed.apiKey);
      body.append("timestamp", String(signed.timestamp));
      body.append("signature", signed.signature);
      body.append("public_id", signed.publicId);
      body.append("allowed_formats", signed.allowedFormats);
      body.append("asset_folder", signed.assetFolder);
      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`,
        { method: "POST", body },
      );
      if (!res.ok) throw new Error("upload failed");
      const json = (await res.json()) as { public_id: string };
      setStatus("idle");
      props.onUploaded(json.public_id);
    } catch {
      setStatus("error");
      toast.error("No pudimos subir la foto. Probá de nuevo.");
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    if (!chosen.type.startsWith("image/"))
      return void toast.error("Elegí una imagen (JPG, PNG o WebP).");
    if (chosen.size > MAX_BYTES)
      return void toast.error(
        "La foto pesa más de 5 MB. Elegí una más liviana.",
      );

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(chosen);
    setPreview(previewRef.current);
    setFile(chosen);
    void upload(chosen);
  };

  const shown =
    preview ??
    (props.publicId && props.cloudName
      ? photoUrl({
          cloudName: props.cloudName,
          publicId: props.publicId,
          size: 320,
        })
      : null);

  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <label
        htmlFor="photo"
        className="relative flex size-40 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-input bg-muted text-muted-foreground transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary"
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- local blob or Cloudinary-optimized URL
          <img src={shown} alt="Tu foto" className="size-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-sm">
            <CameraIcon className="size-8" />
            Agregar foto
          </span>
        )}
        {status === "uploading" && (
          <span
            role="status"
            className="absolute inset-0 flex items-center justify-center bg-background/70"
          >
            <span className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <span className="sr-only">Subiendo foto</span>
          </span>
        )}
      </label>
      <input
        id="photo"
        type="file"
        accept="image/*"
        aria-label="Subí tu foto"
        className="sr-only"
        // One photo at a time: a second pick could land before the first one.
        disabled={status === "uploading" || props.disabled === true}
        onChange={handleChange}
      />
      <p className="text-sm text-muted-foreground">
        Subí tu foto: es lo primero que ven tus clientes. Máximo 5 MB.
      </p>
      {status === "error" && file && (
        <Button
          type="button"
          variant="outline"
          disabled={props.disabled}
          onClick={() => void upload(file)}
        >
          Reintentar
        </Button>
      )}
      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}
    </div>
  );
}
