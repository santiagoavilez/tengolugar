"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { cloudName, linkHost } from "../public-config";
import { PageHub } from "./page-hub";

export function PageContainer() {
  const trpc = useTRPC();
  const router = useRouter();
  const me = useQuery(trpc.account.me.queryOptions());

  // Public-page settings belong to an onboarded barber.
  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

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
