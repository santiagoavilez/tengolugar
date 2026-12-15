"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import { PageLoader } from "~/app/_components/page-loader";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { AccountsTable } from "./accounts-table";

/** /admin data: the accounts and the four access actions. */
export function AdminContainer() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const accounts = useQuery(trpc.admin.accounts.queryOptions());
  const options = {
    onSuccess: () => queryClient.invalidateQueries(trpc.admin.pathFilter()),
    onError: (error: Parameters<typeof errorMessage>[0]) =>
      toast.error(errorMessage(error)),
  };
  const extend = useMutation(trpc.admin.extend.mutationOptions(options));
  const suspend = useMutation(trpc.admin.suspend.mutationOptions(options));
  const reactivate = useMutation(
    trpc.admin.reactivate.mutationOptions(options),
  );
  const setUntil = useMutation(trpc.admin.setUntil.mutationOptions(options));
  const setPlan = useMutation(trpc.admin.setPlan.mutationOptions(options));

  if (accounts.isPending) return <PageLoader />;
  if (accounts.isError)
    return (
      <p role="alert" className="text-destructive">
        No pudimos cargar las cuentas.
      </p>
    );

  return (
    <AccountsTable
      rows={accounts.data}
      pending={
        extend.isPending ||
        suspend.isPending ||
        reactivate.isPending ||
        setUntil.isPending ||
        setPlan.isPending
      }
      onExtend={(accountId) => extend.mutate({ accountId })}
      onSuspend={(accountId) => suspend.mutate({ accountId })}
      onReactivate={(accountId) => reactivate.mutate({ accountId })}
      onSetUntil={(accountId, accessUntil) =>
        setUntil.mutate({ accountId, accessUntil })
      }
      onSetPlan={(accountId, plan) => setPlan.mutate({ accountId, plan })}
    />
  );
}
