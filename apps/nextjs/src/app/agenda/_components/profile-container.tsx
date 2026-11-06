"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "./agenda-nav";
import { ProfileSummary } from "./profile-summary";
import { cloudName, linkHost } from "./public-config";

export function ProfileContainer() {
  const trpc = useTRPC();
  const router = useRouter();
  const me = useQuery(trpc.account.me.queryOptions());

  // The profile belongs to an onboarded barber; everyone else starts at /agenda.
  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

  return (
    <>
      <h1 className="text-[1.75rem] font-extrabold">Perfil</h1>
      <AgendaNav current="perfil" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu perfil. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <ProfileSummary
          name={me.data.professional.name}
          slug={me.data.professional.slug}
          linkHost={linkHost}
          whatsapp={me.data.professional.whatsapp}
          photoPublicId={me.data.professional.photoPublicId}
          cloudName={cloudName}
          bio={me.data.professional.bio}
          locationName={me.data.account.locationName}
          locationAddress={me.data.account.locationAddress}
        />
      )}
    </>
  );
}
