import type { Metadata } from "next";

import { ServicesContainer } from "../_components/services/services-container";

export const metadata: Metadata = {
  title: "Servicios | Tengo Lugar",
};

export default function ServicesPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <ServicesContainer />
    </main>
  );
}
