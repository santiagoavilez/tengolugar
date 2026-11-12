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
  city?: string | null;
  province?: string | null;
}) {
  const location = [
    props.locationName,
    props.locationAddress,
    props.city,
    props.province,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-4">
        {props.photoPublicId && props.cloudName && (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL
          <img
            src={photoUrl({
              cloudName: props.cloudName,
              publicId: props.photoPublicId,
              size: 320,
            })}
            alt={`Foto de ${props.name}`}
            className="size-20 shrink-0 rounded-full object-cover"
          />
        )}
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{props.name}</h2>
          {props.bio && (
            <p className="text-sm text-muted-foreground">{props.bio}</p>
          )}
        </div>
      </div>
      <ul className="divide-y border-y">
        <li className="space-y-3 py-4">
          <Row
            label="Tu link público"
            value={`${props.linkHost}/${props.slug}`}
          />
          <PublicLinkActions slug={props.slug} />
        </li>
        {props.whatsapp && (
          <li className="py-4">
            <Row label="WhatsApp" value={formatWhatsapp(props.whatsapp)} />
          </li>
        )}
        <li className="py-4">
          <Row
            label={
              props.locationName || !location
                ? "Local"
                : "Atendés en tu domicilio"
            }
            value={location || "Sin local cargado"}
          />
        </li>
      </ul>
    </section>
  );
}

function Row(props: { label: string; value: string }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{props.label}</p>
      <p className="font-semibold">{props.value}</p>
    </div>
  );
}
