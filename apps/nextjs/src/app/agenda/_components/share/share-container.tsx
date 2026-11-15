"use client";

import { Skeleton } from "@acme/ui/skeleton";

import { AgendaNav } from "../agenda-nav";
import { SettingsHeader } from "../settings/settings-header";
import { useOnboardedAccount } from "../use-onboarded-account";
import { ShareKit } from "./share-kit";

export function ShareContainer() {
  const { me } = useOnboardedAccount();

  return (
    <>
      <SettingsHeader
        title="Compartir"
        back={{ href: "/agenda/pagina", label: "Mi página" }}
      />
      <AgendaNav current="pagina" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <ShareKit slug={me.data.professional.slug} />
      )}
    </>
  );
}
