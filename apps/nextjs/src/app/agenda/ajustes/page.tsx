import type { Metadata } from "next";

import { SettingsContainer } from "../_components/settings/settings-container";

export const metadata: Metadata = {
  title: "Ajustes | Tengo Lugar",
};

export default function SettingsPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <SettingsContainer />
    </main>
  );
}
