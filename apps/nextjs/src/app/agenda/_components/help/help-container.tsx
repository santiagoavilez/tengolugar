"use client";

import { Skeleton } from "@acme/ui/skeleton";

import { AgendaNav } from "../agenda-nav";
import { linkHost } from "../public-config";
import { SettingsHeader } from "../settings/settings-header";
import { useOnboardedAccount } from "../use-onboarded-account";
import { HelpContent } from "./help-content";

export function HelpContainer() {
  const { me } = useOnboardedAccount();

  return (
    <>
      <SettingsHeader title="Ayuda" />
      <AgendaNav current="ajustes" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <HelpContent
          slug={me.data.professional.slug}
          publicLink={`${linkHost}/${me.data.professional.slug}`}
        />
      )}
    </>
  );
}
