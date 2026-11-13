"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import type { ClientItem } from "./client-list";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { AttendanceSummary } from "../attendance-summary";
import { ReminderSummary } from "../reminder-summary";
import { ClientList } from "./client-list";
import { ClientRecordContainer } from "./client-record-container";
import { WaitlistSummary } from "./waitlist-summary";

/** No-shows of the month, today's WhatsApp reminders and waitlist notices, and every client. */
export function ClientsContainer() {
  const trpc = useTRPC();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ClientItem | null>(null);
  const me = useQuery(trpc.account.me.queryOptions());
  const clients = useQuery({
    ...trpc.booking.clients.queryOptions(),
    enabled: !!me.data,
  });

  // Clients belong to an onboarded barber; everyone else starts at /agenda.
  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

  return (
    <>
      <h1 className="text-[1.75rem] font-extrabold">Clientes</h1>
      <AgendaNav current="clientes" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <AttendanceSummary timeZone={me.data.account.timezone} />
          <ReminderSummary />
          <WaitlistSummary />
          {clients.isError ? (
            <p role="alert" className="text-destructive">
              No pudimos cargar tus clientes. Probá de nuevo en un rato.
            </p>
          ) : !clients.data ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <ClientList
              clients={clients.data.clients}
              timeZone={clients.data.timezone}
              search={search}
              onSearch={setSearch}
              onSelect={setSelected}
            />
          )}
        </>
      )}
      {selected && (
        <ClientRecordContainer
          client={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
