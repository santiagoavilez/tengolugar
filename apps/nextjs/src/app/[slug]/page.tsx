import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";

import { createCaller, createTRPCClerkContext } from "@acme/api";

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

export default async function BarberPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const profile = await getProfile((await props.params).slug);
  if (!profile) notFound();

  return (
    <main className="mx-auto w-full max-w-md pb-16">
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
        />
      </div>
    </main>
  );
}
