import type { Metadata } from "next";

import { ScheduleContainer } from "../_components/schedule/schedule-container";

export const metadata: Metadata = {
  title: "Horarios | Turnos",
};

export default function SchedulePage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-4 py-8">
      <ScheduleContainer />
    </main>
  );
}
