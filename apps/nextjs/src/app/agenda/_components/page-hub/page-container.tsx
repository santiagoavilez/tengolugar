"use client";

import { Skeleton } from "@acme/ui/skeleton";

import { AgendaNav } from "../agenda-nav";
import { cloudName, linkHost } from "../public-config";
import { useOnboardedAccount } from "../use-onboarded-account";
import { PageHub } from "./page-hub";

export function PageContainer() {
  const { me } = useOnboardedAccount();

  return (
    <>
      <AgendaNav current="pagina" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <PageHub
          name={me.data.professional.name}
          slug={me.data.professional.slug}
          publicLink={`${linkHost}/${me.data.professional.slug}`}
          photoPublicId={me.data.professional.photoPublicId}
          cloudName={cloudName}
        />
      )}
    </>
  );
}
