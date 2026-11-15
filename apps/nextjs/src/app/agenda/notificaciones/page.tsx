import type { Metadata } from "next";

import { AgendaNav } from "../_components/agenda-nav";
import { NotificationsContainer } from "../_components/notifications/notifications-container";
import { SettingsHeader } from "../_components/settings/settings-header";

export const metadata: Metadata = {
  title: "Notificaciones | Tengo Lugar",
};

export default function NotificationsPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <SettingsHeader
        title="Notificaciones"
        back={{ href: "/agenda", label: "Agenda" }}
      />
      <AgendaNav current="agenda" />
      <NotificationsContainer />
    </main>
  );
}
