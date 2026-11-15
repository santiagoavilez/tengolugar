import type { Metadata } from "next";

import { CancellationWindowContainer } from "../_components/schedule/cancellation-window";
import { ScheduleContainer } from "../_components/schedule/schedule-container";

export const metadata: Metadata = {
  title: "Horarios | Tengo Lugar",
};

export default function SchedulePage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <ScheduleContainer />
      <CancellationWindowContainer />
    </main>
  );
}
