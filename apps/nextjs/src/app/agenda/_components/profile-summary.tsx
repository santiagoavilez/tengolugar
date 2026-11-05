import { Card, CardContent, CardHeader, CardTitle } from "@acme/ui/card";

import { photoUrl } from "~/lib/cloudinary";
import { PublicLinkActions } from "./public-link-actions";

// "5492984123456" -> "+54 9 2984123456"
const formatWhatsapp = (digits: string) =>
  `+${digits.slice(0, 2)} ${digits.slice(2, 3)} ${digits.slice(3)}`;

export function ProfileSummary(props: {
  name: string;
  slug: string;
  linkHost: string;
  whatsapp: string | null;
  photoPublicId: string | null;
  cloudName?: string;
  bio: string | null;
  locationName: string | null;
  locationAddress: string | null;
}) {
  const hasLocation = !!(props.locationName ?? props.locationAddress);
  const location = [props.locationName, props.locationAddress]
    .filter(Boolean)
    .join(", ");

  return (
    <Card>
      <CardHeader className="items-center text-center">
        {props.photoPublicId && props.cloudName && (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL
          <img
            src={photoUrl({
              cloudName: props.cloudName,
              publicId: props.photoPublicId,
              size: 320,
            })}
            alt={`Foto de ${props.name}`}
            className="size-32 rounded-full object-cover"
          />
        )}
        <CardTitle>{props.name}</CardTitle>
        {props.bio && (
          <p className="text-sm text-muted-foreground">{props.bio}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Row
          label="Tu link público"
          value={`${props.linkHost}/${props.slug}`}
        />
        <PublicLinkActions slug={props.slug} />
        {props.whatsapp && (
          <Row label="WhatsApp" value={formatWhatsapp(props.whatsapp)} />
        )}
        <Row
          label={
            props.locationName || !hasLocation
              ? "Local"
              : "Atendés en tu domicilio"
          }
          value={hasLocation ? location : "Sin local cargado"}
        />
      </CardContent>
    </Card>
  );
}

function Row(props: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{props.label}</p>
      <p className="font-medium">{props.value}</p>
    </div>
  );
}
