"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { toast } from "@acme/ui/toast";

import { PageLoader } from "~/app/_components/page-loader";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { SettingsHeader } from "../settings/settings-header";
import { useOnboardedAccount } from "../use-onboarded-account";
import { DepositSettingsForm } from "./deposit-settings-form";

export function DepositSettingsContainer() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { me, notOnboarded } = useOnboardedAccount();
  const save = useMutation(
    trpc.account.updateDeposit.mutationOptions({
      onSuccess: async () => {
        toast.success("Seña guardada");
        await queryClient.invalidateQueries({
          queryKey: trpc.account.me.queryKey(),
        });
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  const content = () => {
    if (me.isError)
      return (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      );
    if (me.isPending || notOnboarded || !me.data) return <PageLoader />;
    const { account, professional } = me.data;
    return (
      <DepositSettingsForm
        // Remount on every saved state so the switch compares against it.
        key={`${professional.depositEnabled}`}
        defaultValues={{
          depositEnabled: professional.depositEnabled,
          depositAmount: professional.depositAmount,
          transferAlias: professional.transferAlias,
          holdMinutes: account.holdMinutes,
        }}
        isPending={save.isPending}
        onSubmit={(values) => save.mutate(values)}
      />
    );
  };

  return (
    <>
      <SettingsHeader title="Seña" />
      <AgendaNav current="ajustes" />
      {content()}
    </>
  );
}
