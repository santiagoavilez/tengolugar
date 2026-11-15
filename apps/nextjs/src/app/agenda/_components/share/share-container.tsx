"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { SettingsHeader } from "../settings/settings-header";
import { ShareKit } from "./share-kit";

export function ShareContainer() {
  const trpc = useTRPC();
  const router = useRouter();
  const me = useQuery(trpc.account.me.queryOptions());

  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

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
