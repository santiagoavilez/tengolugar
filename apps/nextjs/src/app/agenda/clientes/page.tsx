import type { Metadata } from "next";

import { ClientsContainer } from "../_components/clients/clients-container";

export const metadata: Metadata = {
  title: "Clientes | Tengo Lugar",
};

export default function ClientsPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <ClientsContainer />
    </main>
  );
}
