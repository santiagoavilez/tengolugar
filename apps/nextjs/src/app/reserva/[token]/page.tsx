import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";

import type { RouterOutputs } from "@acme/api";
import { createCaller, createTRPCClerkContext } from "@acme/api";
import { PublicBookingTokenSchema } from "@acme/db";

import { ReservationContainer } from "./_components/reservation-container";

// The token is the credential: this page must never be indexed, and it must
// not leak the URL (the token) to other sites through the Referer header.
export const metadata: Metadata = {
  title: "Tu turno",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ReservationPage(props: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { token } = await props.params;
  if (!PublicBookingTokenSchema.safeParse({ token }).success) notFound();
  let initialData: RouterOutputs["publicBooking"]["get"] | undefined;
  try {
    initialData = await createCaller(
      await createTRPCClerkContext(),
    ).publicBooking.get({ token });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound();
    // Let the browser load the reservation and render its own retry state.
  }
  const { nuevo } = await props.searchParams;
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <ReservationContainer
        token={token}
        fresh={nuevo === "1"}
        initialData={initialData}
      />
    </main>
  );
}
