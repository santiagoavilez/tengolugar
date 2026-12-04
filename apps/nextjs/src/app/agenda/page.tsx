import type { Metadata } from "next";
import { Suspense } from "react";

import { selectAgendaSchedule } from "~/lib/agenda-copilot-config";
import { AgendaContainer } from "./_components/agenda-container";

export const metadata: Metadata = {
  title: "Agenda | Tengo Lugar",
};

export default function AgendaPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pt-6">
      {/* useSearchParams (the ?fecha= date) needs a Suspense boundary. */}
      <Suspense>
        <AgendaContainer agendaCopilotEnabled={Boolean(selectAgendaSchedule)} />
      </Suspense>
    </main>
  );
}
