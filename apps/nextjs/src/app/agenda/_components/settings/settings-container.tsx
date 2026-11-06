"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { cloudName, linkHost } from "../public-config";
import { SettingsHub } from "./settings-hub";

export function SettingsContainer() {
  const trpc = useTRPC();
  const router = useRouter();
  const me = useQuery(trpc.account.me.queryOptions());

  // Settings belong to an onboarded barber; everyone else starts at /agenda.
  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

  return (
    <>
      <h1 className="text-[1.75rem] font-extrabold">Ajustes</h1>
      <AgendaNav current="ajustes" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <SettingsHub
          name={me.data.professional.name}
          publicLink={`${linkHost}/${me.data.professional.slug}`}
          photoPublicId={me.data.professional.photoPublicId}
          cloudName={cloudName}
          account={
            <SignOutButton redirectUrl="/">
              <button
                type="button"
                className="flex min-h-14 w-full items-center px-4 font-semibold text-destructive transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                Cerrar sesión
              </button>
            </SignOutButton>
          }
        />
      )}
    </>
  );
}
