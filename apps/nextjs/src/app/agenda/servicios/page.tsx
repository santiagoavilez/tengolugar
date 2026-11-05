import type { Metadata } from "next";

import { ServicesContainer } from "../_components/services/services-container";

export const metadata: Metadata = {
  title: "Servicios | Turnos",
};

export default function ServicesPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-4 py-8">
      <ServicesContainer />
    </main>
  );
}
