import type { Metadata } from "next";

import { ProfileContainer } from "../_components/profile-container";

export const metadata: Metadata = {
  title: "Perfil | Tengo Lugar",
};

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <ProfileContainer />
    </main>
  );
}
