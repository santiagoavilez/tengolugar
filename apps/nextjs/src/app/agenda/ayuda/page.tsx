import type { Metadata } from "next";

import { HelpContainer } from "../_components/help/help-container";

export const metadata: Metadata = {
  title: "Ayuda | Tengo Lugar",
};

export default function HelpPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <HelpContainer />
    </main>
  );
}
