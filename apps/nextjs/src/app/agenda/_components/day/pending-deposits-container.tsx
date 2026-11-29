"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { useRefreshAgenda } from "../use-refresh-agenda";
import { PendingDepositCard } from "./pending-deposit-card";

export function PendingDepositsContainer({ timeZone }: { timeZone: string }) {
  const trpc = useTRPC();
  const client = useQueryClient();
  const refreshAgenda = useRefreshAgenda();
  const pending = useQuery(trpc.deposit.pendingDeposits.queryOptions());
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
  const busy = approve.isPending || reject.isPending || resolveLate.isPending;

  if (!pending.data && pending.isError)
    return (
      <p role="alert" className="text-sm text-destructive">
        No pudimos cargar las señas pendientes.
      </p>
    );
  if (!pending.data?.length) return null;

  return (
    <section
      aria-label="Señas pendientes"
      className="grid gap-3 sm:grid-cols-2"
    >
      {pending.data.map((deposit) => (
        <PendingDepositCard
          key={deposit.bookingId}
          deposit={deposit}
          timeZone={timeZone}
          busy={busy}
          onApprove={() => approve.mutate({ bookingId: deposit.bookingId })}
          onReject={(reason) =>
            reject.mutate({ bookingId: deposit.bookingId, reason })
          }
          onResolveLate={() =>
            resolveLate.mutate({ bookingId: deposit.bookingId })
          }
        />
      ))}
    </section>
  );
}
