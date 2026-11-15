import type { Metadata } from "next";
import { Suspense } from "react";

import { AgendaContainer } from "./_components/agenda-container";

export const metadata: Metadata = {
  title: "Agenda | Tengo Lugar",
};

export default function AgendaPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      {/* useSearchParams (the ?fecha= date) needs a Suspense boundary. */}
      <Suspense>
        <AgendaContainer />
      </Suspense>
    </main>
  );
}
