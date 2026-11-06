import type { Metadata } from "next";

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
}) {
  const { token } = await props.params;
  return (
    <main className="mx-auto w-full max-w-md px-4 py-10">
      <ReservationContainer token={token} />
    </main>
  );
}
