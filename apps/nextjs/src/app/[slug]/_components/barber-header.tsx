import { CheckCircledIcon } from "@radix-ui/react-icons";

import { photoUrl } from "~/lib/cloudinary";
import { formatPrice } from "~/lib/service-format";
import { StatusChip } from "./status-chip";

const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

/**
 * Who the client is booking with: the photo up top, then a sheet with
 * whether they are open, the name, bio, starting price and what booking means.
 */
export function BarberHeader(props: {
  name: string;
  bio: string | null;
  photoPublicId: string | null;
  cloudName?: string;
  status: { open: boolean; label: string };
  /** Cheapest active service, or null without services. */
  fromPrice: number | null;
}) {
  const photo =
    props.photoPublicId && props.cloudName
      ? photoUrl({
          cloudName: props.cloudName,
          publicId: props.photoPublicId,
          size: 800,
        })
      : null;

  return (
    <header>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL
        <img
          src={photo}
          alt={`Foto de ${props.name}`}
          className="aspect-[4/3] w-full bg-secondary object-cover"
        />
      ) : (
        <div className="flex aspect-[2/1] w-full items-center justify-center bg-secondary">
          <span
            aria-hidden
            className="flex size-24 items-center justify-center rounded-full bg-primary text-3xl font-bold text-primary-foreground"
          >
            {initials(props.name)}
          </span>
        </div>
      )}

      <div className="relative -mt-7 rounded-t-sheet bg-background px-5 pt-6">
        <StatusChip open={props.status.open} label={props.status.label} />
        <h1 className="mt-3 text-[1.625rem] font-extrabold leading-tight tracking-tight">
          {props.name}
        </h1>
        {props.bio && (
          <p className="mt-1 text-[0.9375rem] text-muted-foreground">
            {props.bio}
          </p>
        )}
        {props.fromPrice !== null && (
          <p className="mt-2 font-semibold">
            Desde {formatPrice(props.fromPrice)}
          </p>
        )}
        <p className="mt-4 flex items-start gap-3 border-y py-3">
          <CheckCircledIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            <span className="block font-semibold">
              Tu turno queda confirmado al instante
            </span>
            <span className="block text-sm text-muted-foreground">
              Lo ves o lo cancelás desde tu link privado
            </span>
          </span>
        </p>
      </div>
    </header>
  );
}
