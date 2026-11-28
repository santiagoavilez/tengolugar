import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";

import { createCaller, createTRPCClerkContext } from "@acme/api";

import { DemoStrip } from "~/app/_components/demo-strip";
import { cloudName } from "~/app/agenda/_components/public-config";
import { env } from "~/env";
import { startingPrice, statusLabel } from "~/lib/public-page";
import { todayIn } from "~/lib/schedule-exceptions";
import { BarberHeader } from "./_components/barber-header";
import { BookingBar } from "./_components/booking-bar";
import { BookingFlow } from "./_components/booking-flow";
import { GalleryStrip } from "./_components/gallery-strip";
import { HoursSection } from "./_components/hours-section";
import { MyBookings } from "./_components/my-bookings";
import { PlaceSection } from "./_components/place-section";
import { profileOrNull } from "./profile-or-null";

const getProfile = cache(async (slug: string) =>
  profileOrNull(async () =>
    createCaller(await createTRPCClerkContext()).publicBooking.profile({
      slug,
    }),
  ),
);

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const profile = await getProfile((await props.params).slug);
  if (!profile) return { title: "Profesional no encontrado" };
  const title = `${profile.name} | Sacá tu turno`;
  const description = `Reservá tu turno con ${profile.name}${profile.bio ? `. ${profile.bio}` : "."}`;
  // A page's openGraph replaces the layout's whole object, so it repeats the shared fields.
  return {
    title,
    description,
    alternates: { canonical: `/${profile.slug}` },
    openGraph: {
      type: "website",
      siteName: "Tengo Lugar",
      locale: "es_AR",
      url: `/${profile.slug}`,
      title,
      description,
      images: [
        {
          url: `/api/og/${profile.slug}`,
          width: 1200,
          height: 630,
          alt: profile.name,
        },
      ],
    },
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export default async function BarberPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ fecha?: string; hora?: string }>;
}) {
  const profile = await getProfile((await props.params).slug);
  if (!profile) notFound();
  // A waitlist notice links here with the freed day and time.
  const { fecha, hora } = await props.searchParams;
  const preselect =
    fecha && hora && DATE.test(fecha) && TIME.test(hora)
      ? { date: fecha, time: hora }
      : null;
  const now = new Date();

  return (
    <main className="mx-auto w-full max-w-md pb-32">
      {profile.isDemo && <DemoStrip where="public" />}
      <BarberHeader
        name={profile.name}
        bio={profile.bio}
        photoPublicId={profile.photoPublicId}
        cloudName={cloudName}
        status={{
          open: profile.status.open,
          label: statusLabel(profile.status, now, profile.timezone),
        }}
        fromPrice={startingPrice(profile.services)}
      />
      <div className="space-y-8 px-5 pt-6">
        <GalleryStrip
          name={profile.name}
          photos={profile.photos}
          cloudName={cloudName}
        />
        <div
          id="reservar"
          className={profile.isDemo ? "scroll-mt-24" : "scroll-mt-4"}
        >
          <MyBookings slug={profile.slug} />
          {profile.available ? (
            <BookingFlow
              profile={profile}
              today={todayIn(now, profile.timezone)}
              preselect={preselect}
            />
          ) : (
            // The account stopped paying: existing bookings above still work.
            <p role="status" className="rounded-xl border p-4 text-center">
              Agenda no disponible por el momento, contactá al negocio.
            </p>
          )}
        </div>
        <PlaceSection
          locationName={profile.locationName}
          locationAddress={profile.locationAddress}
          city={profile.city}
          province={profile.province}
          mapsApiKey={env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}
          mapsMapId={env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID}
        />
        <HoursSection hours={profile.hours} />
      </div>
      <BookingBar whatsapp={profile.whatsapp} />
    </main>
  );
}
