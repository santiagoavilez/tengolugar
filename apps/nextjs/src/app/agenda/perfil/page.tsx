import type { Metadata } from "next";

import { ProfileContainer } from "../_components/profile-container";
import { PushSettingsContainer } from "../_components/push-settings-container";

export const metadata: Metadata = {
  title: "Perfil | Turnos",
};

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-4 py-8">
      <ProfileContainer />
      <PushSettingsContainer />
    </main>
  );
}
