import { Trash2Icon } from "lucide-react";

import { Button } from "@acme/ui/button";

import { photoUrl } from "~/lib/cloudinary";

export interface GalleryPhoto {
  id: string;
  publicId: string;
}

/** The barber's work photos: counter, 3-column grid and a delete button per photo. */
export function GalleryGrid(props: {
  photos: readonly GalleryPhoto[];
  /** The plan's photo limit (`PLAN_LIMITS`). */
  max: number;
  cloudName?: string;
  onRemove: (photo: GalleryPhoto) => void;
  isRemoving: boolean;
}) {
  if (props.photos.length === 0)
    return (
      <p className="text-center text-sm text-muted-foreground">
        Todavía no subiste fotos. Mostrá tus mejores trabajos.
      </p>
    );

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {props.photos.length} de {props.max}
      </p>
      <ul className="grid grid-cols-3 gap-2">
        {props.photos.map((photo) => (
          <li
            key={photo.id}
            className="relative aspect-square overflow-hidden rounded-lg bg-muted"
          >
            {props.cloudName && (
              // eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL
              <img
                src={photoUrl({
                  cloudName: props.cloudName,
                  publicId: photo.publicId,
                  size: 240,
                })}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            )}
            <Button
              type="button"
              size="icon"
              variant="secondary"
              aria-label="Borrar foto"
              disabled={props.isRemoving}
              onClick={() => props.onRemove(photo)}
              className="absolute right-1 top-1 size-8 rounded-full"
            >
              <Trash2Icon />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
