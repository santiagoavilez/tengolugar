"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import { useTRPC } from "~/trpc/react";
import { appOrigin } from "../public-config";
import { WaitlistNotices } from "./waitlist-notices";

/** Freed slots to offer by WhatsApp; a sent one leaves the list. */
export function WaitlistSummary() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const pending = useQuery(trpc.waitlist.pending.queryOptions());
  const mark = useMutation(
    trpc.waitlist.markNotified.mutationOptions({
      // WhatsApp already opened: say it so the item left in the list is clear.
      onError: () =>
        toast.error("No pudimos registrar el aviso. Probá de nuevo."),
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: trpc.waitlist.pending.queryKey(),
        }),
    }),
  );
  // Secondary info: no skeleton or error banner over the page.
  if (!pending.data) return null;
  return (
    <WaitlistNotices
      items={pending.data.items}
      timeZone={pending.data.timezone}
      professionalName={pending.data.professionalName}
      origin={appOrigin}
      onNotify={(item) =>
        mark.mutate({ entryId: item.entryId, startsAt: item.startsAt })
      }
    />
  );
}
