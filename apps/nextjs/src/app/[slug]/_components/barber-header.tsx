import { ChatBubbleIcon, DrawingPinIcon } from "@radix-ui/react-icons";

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

/** Who the client is booking with: photo, name, bio, where, and a WhatsApp shortcut. */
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
  const place = [props.locationName, props.locationAddress]
    .filter(Boolean)
    .join(" · ");

  return (
    <header className="flex flex-col items-center gap-3 bg-gradient-to-b from-amber-100/70 to-background px-4 pb-6 pt-8 text-center">
      {props.photoPublicId && props.cloudName ? (
        // eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL
        <img
          src={photoUrl({
            cloudName: props.cloudName,
            publicId: props.photoPublicId,
            size: 288,
          })}
          alt={`Foto de ${props.name}`}
          className="size-28 rounded-full object-cover shadow-md ring-4 ring-background"
        />
      ) : (
        <span
          aria-hidden
          className="flex size-28 items-center justify-center rounded-full bg-primary text-3xl font-semibold text-primary-foreground shadow-md ring-4 ring-background"
        >
          {initials(props.name)}
        </span>
      )}
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">{props.name}</h1>
        {props.bio && (
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">
            {props.bio}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {map && place && (
          <Button asChild variant="outline" size="sm">
            <a href={map} target="_blank" rel="noreferrer">
              <DrawingPinIcon />
              {place}
            </a>
          </Button>
        )}
        {chat && (
          <Button asChild variant="outline" size="sm">
            <a href={chat} target="_blank" rel="noreferrer">
              <ChatBubbleIcon />
              WhatsApp
            </a>
          </Button>
        )}
      </div>
    </header>
  );
}
