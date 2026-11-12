"use client";

import type { ChangeEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { CameraIcon } from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";

import type { SignedUpload } from "~/lib/uploads/cloudinary-upload";
import { photoUrl } from "~/lib/cloudinary";
import { useSignedUpload } from "~/lib/uploads/use-signed-upload";

/**
 * Profile photo picker (round, with preview). The upload itself is
 * `useSignedUpload`; this component is only its avatar UI.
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
  const { status, upload, retry, canRetry } = useSignedUpload({
    sign: props.signUpload,
    onUploaded: props.onUploaded,
  });
  const [preview, setPreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen || !upload(chosen)) return;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(chosen);
    setPreview(previewRef.current);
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
      {canRetry && (
        <Button
          type="button"
          variant="outline"
          disabled={props.disabled}
          onClick={retry}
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
