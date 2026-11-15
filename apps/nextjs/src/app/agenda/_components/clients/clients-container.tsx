"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import type { ClientItem } from "./client-list";
import { PageLoader } from "~/app/_components/page-loader";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { AttendanceSummary } from "../attendance-summary";
import { ReminderSummary } from "../reminder-summary";
/** No-shows of the month, today's WhatsApp reminders and waitlist notices, and every client. */
import { useOnboardedAccount } from "../use-onboarded-account";
import { ClientList } from "./client-list";
import { ClientRecordContainer } from "./client-record-container";
import { WaitlistSummary } from "./waitlist-summary";

export function ClientsContainer() {
  const trpc = useTRPC();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ClientItem | null>(null);
  const { me } = useOnboardedAccount();
  const clients = useQuery({
    ...trpc.booking.clients.queryOptions(),
    enabled: !!me.data,
  });

  return (
    <>
      <h1 className="text-[1.75rem] font-extrabold">Clientes</h1>
      <AgendaNav current="clientes" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <PageLoader />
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
