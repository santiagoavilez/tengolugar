"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";
import { Skeleton } from "@acme/ui/skeleton";
import { toast } from "@acme/ui/toast";

import type { ClientItem } from "./client-list";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { ClientRecord } from "./client-record";

export function ClientRecordContainer(props: {
  client: ClientItem;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // The editor seeds its draft once: always start from a note fetched after
  // opening, never from a cached one a save could then overwrite.
  const record = useQuery({
    ...trpc.clients.record.queryOptions({ clientKey: props.client.key }),
    refetchOnMount: "always",
  });
  const save = useMutation(
    trpc.clients.saveNote.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries(trpc.clients.pathFilter());
        toast.success("Nota guardada");
      },
    }),
  );

  return (
    <Sheet open onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent className="gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <SheetTitle className="pr-12">{props.client.name}</SheetTitle>
        <SheetDescription>Notas e historial de visitas</SheetDescription>
        {record.isError ? (
          <p role="alert">{errorMessage(record.error)}</p>
        ) : !record.data || !record.isFetchedAfterMount ? (
          <Skeleton className="h-40 w-full" />
        ) : !record.data.client ? (
          <p>No encontramos a este cliente</p>
        ) : (
          <ClientRecord
            key={props.client.key}
            record={record.data}
            now={new Date()}
            isSaving={save.isPending}
            error={save.isError ? errorMessage(save.error) : undefined}
            onSave={(note) =>
              save.mutate({ clientKey: props.client.key, note })
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
