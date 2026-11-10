import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";

import { createCaller, createTRPCClerkContext } from "@acme/api";

import { DemoStrip } from "~/app/_components/demo-strip";
import { cloudName } from "~/app/agenda/_components/public-config";
import { todayIn } from "~/lib/schedule-exceptions";
import { BarberHeader } from "./_components/barber-header";
import { BookingFlow } from "./_components/booking-flow";
import { MyBookings } from "./_components/my-bookings";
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
  if (!profile) return { title: "Barbero no encontrado" };
  return {
    title: `${profile.name} | Sacá tu turno`,
    description: `Reservá tu turno con ${profile.name}${profile.bio ? `. ${profile.bio}` : "."}`,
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

  return (
    <main className="mx-auto w-full max-w-md pb-16">
      {profile.isDemo && <DemoStrip where="public" />}
      <BarberHeader
        name={profile.name}
        bio={profile.bio}
        photoPublicId={profile.photoPublicId}
        cloudName={cloudName}
        whatsapp={profile.whatsapp}
        locationName={profile.locationName}
        locationAddress={profile.locationAddress}
      />
      <div className="px-5 pt-6">
        <MyBookings slug={profile.slug} />
        <BookingFlow
          profile={profile}
          today={todayIn(new Date(), profile.timezone)}
          preselect={preselect}
        />
      </div>
    </main>
  );
}
