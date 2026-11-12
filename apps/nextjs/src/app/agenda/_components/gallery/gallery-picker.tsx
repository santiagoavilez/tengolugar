"use client";

import type { ChangeEvent } from "react";
import { PlusIcon } from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";

import type { SignedUpload } from "~/lib/uploads/cloudinary-upload";
import { useSignedUpload } from "~/lib/uploads/use-signed-upload";

/** Square "Agregar foto" tile: picks one image and uploads it signed. */
export function GalleryPicker(props: {
  sign: () => Promise<SignedUpload>;
  onUploaded: (publicId: string) => void;
  /** The parent is still saving the last upload. */
  disabled: boolean;
}) {
  const { status, upload, retry, canRetry } = useSignedUpload({
    sign: props.sign,
    onUploaded: props.onUploaded,
  });

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) upload(file);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <label
        htmlFor="gallery-photo"
        className="relative flex size-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-input bg-muted text-sm text-muted-foreground transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary"
      >
        <PlusIcon className="size-6" />
        Agregar foto
        {status === "uploading" && (
          <span
            role="status"
            className="absolute inset-0 flex items-center justify-center rounded-lg bg-background/70"
          >
            <span className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <span className="sr-only">Subiendo foto</span>
          </span>
        )}
      </label>
      <input
        id="gallery-photo"
        type="file"
        accept="image/*"
        className="sr-only"
        // One photo at a time: a second pick could land before the first one.
        disabled={status === "uploading" || props.disabled}
        onChange={handleChange}
      />
      <p className="text-xs text-muted-foreground">
        JPG, PNG o WebP. Máximo 5 MB.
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
    </div>
  );
}
