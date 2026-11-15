import { createCaller, createTRPCClerkContext } from "@acme/api";

import { profileOrNull } from "~/app/[slug]/profile-or-null";
import { cloudName } from "~/app/agenda/_components/public-config";
import { photoUrl } from "~/lib/cloudinary";
import { OgCard } from "../og-card";
import { ogImageResponse } from "../og-response";

/** A barber's link-preview image: their photo and name on the brand card. */
export async function GET(
  _request: Request,
  props: { params: Promise<{ slug: string }> },
) {
  const { slug } = await props.params;
  const profile = await profileOrNull(async () =>
    createCaller(await createTRPCClerkContext()).publicBooking.profile({
      slug,
    }),
  );
  if (!profile) return new Response(null, { status: 404 });

  return ogImageResponse((logo) => (
    <OgCard
      logo={logo}
      barber={{
        name: profile.name,
        photoUrl:
          profile.photoPublicId && cloudName
            ? photoUrl({
                cloudName,
                publicId: profile.photoPublicId,
                size: 600,
                format: "jpg",
              })
            : null,
      }}
    />
  ));
}
