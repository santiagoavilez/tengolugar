"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RouterOutputs } from "@acme/api";
import { toast } from "@acme/ui/toast";

import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { appOrigin } from "../public-config";
import { useRefreshAgenda } from "../use-refresh-agenda";
import { PendingDepositCard } from "./pending-deposit-card";
import { RejectedDepositContact } from "./rejected-deposit-contact";

type Pending = RouterOutputs["deposit"]["pendingDeposits"][number];

export function PendingDepositsContainer({
  timeZone,
  now,
}: {
  timeZone: string;
  now: Date;
}) {
  const trpc = useTRPC();
  const client = useQueryClient();
  const refreshAgenda = useRefreshAgenda();
  const pending = useQuery(trpc.deposit.pendingDeposits.queryOptions());
  const me = useQuery(trpc.account.me.queryOptions());
  const [rejected, setRejected] = useState<Pending>();
  const refresh = async () => {
    await Promise.all([
      refreshAgenda(),
      client.invalidateQueries({
        queryKey: trpc.deposit.pendingDeposits.queryKey(),
      }),
    ]);
  };
  const approve = useMutation(
    trpc.deposit.approveDeposit.mutationOptions({
      onSuccess: refresh,
      // Refresh on failure too: an already resolved or expired card must go away.
      onError: (error) => {
        toast.error(errorMessage(error));
        void refresh();
      },
    }),
  );
  const reject = useMutation(
    trpc.deposit.rejectDeposit.mutationOptions({
      onSuccess: refresh,
      // Refresh on failure too: an already resolved or expired card must go away.
      onError: (error) => {
        toast.error(errorMessage(error));
        void refresh();
      },
    }),
  );
  const resolveLate = useMutation(
    trpc.deposit.resolveLateDeposit.mutationOptions({
      onSuccess: refresh,
      onError: (error) => {
        toast.error(errorMessage(error));
        void refresh();
      },
    }),
  );
  const onError = (error: Parameters<typeof errorMessage>[0]) => {
    toast.error(errorMessage(error));
    void refresh();
  };
  const payAtVenue = useMutation(
    trpc.deposit.payAtVenue.mutationOptions({ onSuccess: refresh, onError }),
  );
  const markAttendance = useMutation(
    trpc.booking.markAttendance.mutationOptions({
      onSuccess: refresh,
      onError,
    }),
  );
  const busy =
    approve.isPending ||
    reject.isPending ||
    resolveLate.isPending ||
    payAtVenue.isPending ||
    markAttendance.isPending;

  if (!rejected && !pending.data && pending.isError)
    return (
      <p role="alert" className="text-sm text-destructive">
        No pudimos cargar las señas pendientes.
      </p>
    );
  if (!rejected && !pending.data?.length) return null;

  const slug = me.data?.professional.slug;
  const publicLink = slug
    ? new URL(`/${encodeURIComponent(slug)}`, appOrigin).href
    : null;

  return (
    <section
      aria-label="Señas pendientes"
      className="grid w-full gap-3 sm:grid-cols-2"
    >
      {rejected && (
        <RejectedDepositContact
          deposit={rejected}
          timeZone={timeZone}
          publicLink={publicLink}
          onDismiss={() => setRejected(undefined)}
        />
      )}
      {pending.data?.map((deposit) => (
        <PendingDepositCard
          key={`${deposit.bookingId}:${deposit.receiptRevision}`}
          deposit={deposit}
          timeZone={timeZone}
          now={now}
          busy={busy}
          onApprove={() =>
            approve.mutate({
              bookingId: deposit.bookingId,
              receiptRevision: deposit.receiptRevision,
            })
          }
          onReject={(reason) =>
            reject.mutate(
              {
                bookingId: deposit.bookingId,
                receiptRevision: deposit.receiptRevision,
                reason,
              },
              { onSuccess: () => setRejected(deposit) },
            )
          }
          onPayAtVenue={() =>
            payAtVenue.mutate({
              bookingId: deposit.bookingId,
              receiptRevision: deposit.receiptRevision,
            })
          }
          onNoShow={() =>
            markAttendance.mutate({ id: deposit.bookingId, status: "no_show" })
          }
          onResolveLate={() =>
            resolveLate.mutate({ bookingId: deposit.bookingId })
          }
        />
      ))}
    </section>
  );
}
