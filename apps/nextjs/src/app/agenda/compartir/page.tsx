import type { Metadata } from "next";

import { ShareContainer } from "../_components/share/share-container";

export const metadata: Metadata = {
  title: "Compartir | Tengo Lugar",
};

export default function SharePage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <ShareContainer />
    </main>
  );
}
