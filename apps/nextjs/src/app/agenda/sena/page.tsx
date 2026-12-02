import type { Metadata } from "next";

import { DepositSettingsContainer } from "../_components/deposit/deposit-settings-container";

export const metadata: Metadata = {
  title: "Seña | Tengo Lugar",
};

export default function DepositSettingsPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <DepositSettingsContainer />
    </main>
  );
}
