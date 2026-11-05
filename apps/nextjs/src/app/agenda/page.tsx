import type { Metadata } from "next";

import { AgendaContainer } from "./_components/agenda-container";

export const metadata: Metadata = {
  title: "Agenda | Turnos",
};

export default function AgendaPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-4 py-8">
      <AgendaContainer />
    </main>
  );
}
