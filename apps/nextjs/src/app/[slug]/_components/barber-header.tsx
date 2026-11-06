import {
  ChatBubbleIcon,
  CheckCircledIcon,
  DrawingPinIcon,
} from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";

import { photoUrl } from "~/lib/cloudinary";
import { barberWhatsappUrl, mapsUrl } from "~/lib/public-booking-links";

const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

/**
 * Who the client is booking with, as a listing: the photo up top, then a
 * sheet with the name, bio, where, and what booking here means.
 */
export function BarberHeader(props: {
  name: string;
  bio: string | null;
  photoPublicId: string | null;
  cloudName?: string;
  whatsapp: string | null;
  locationName: string | null;
  locationAddress: string | null;
}) {
  const chat = barberWhatsappUrl(props.whatsapp);
  const map = mapsUrl(props.locationName, props.locationAddress);
  // Empty strings count as missing, like the confirmation summary does.
  const place = [props.locationName, props.locationAddress].find(Boolean);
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
        <h1 className="text-[1.625rem] font-extrabold leading-tight tracking-tight">
          {props.name}
        </h1>
        {props.bio && (
          <p className="mt-1 text-[0.9375rem] text-muted-foreground">
            {props.bio}
          </p>
        )}

        <ul className="mt-4 divide-y border-y">
          {place && (
            <li className="flex items-center gap-3 py-3">
              <DrawingPinIcon aria-hidden className="size-5 shrink-0" />
              <span className="min-w-0 flex-1">
                {map ? (
                  <a
                    href={map}
                    target="_blank"
                    rel="noreferrer"
                    className="block font-semibold underline-offset-4 hover:underline"
                  >
                    {place}
                  </a>
                ) : (
                  <span className="block font-semibold">
                    {place}
                  </span>
                )}
                {props.locationName && props.locationAddress && (
                  <span className="block truncate text-sm text-muted-foreground">
                    {props.locationAddress}
                  </span>
                )}
              </span>
            </li>
          )}
          <li className="flex items-center gap-3 py-3">
            <CheckCircledIcon aria-hidden className="size-5 shrink-0" />
            <span className="flex-1">
              <span className="block font-semibold">
                Tu turno queda confirmado al instante
              </span>
              <span className="block text-sm text-muted-foreground">
                Lo ves o lo cancelás desde tu link privado
              </span>
            </span>
          </li>
        </ul>

        {chat && (
          <Button
            asChild
            variant="outline"
            className="mt-4 h-11 w-full rounded-xl border-border font-semibold"
          >
            <a href={chat} target="_blank" rel="noreferrer">
              <ChatBubbleIcon />
              Escribile por WhatsApp
            </a>
          </Button>
        )}
      </div>
    </header>
  );
}
