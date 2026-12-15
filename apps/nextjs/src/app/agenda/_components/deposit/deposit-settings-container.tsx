"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { PLAN_LIMITS } from "@acme/db/access-rules";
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
      onError: async (error) => {
        toast.error(errorMessage(error));
        // Changed in another tab or device: show what is really saved.
        if (error.data?.code === "CONFLICT")
          await queryClient.invalidateQueries({
            queryKey: trpc.account.me.queryKey(),
          });
      },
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
    const { account, professional, plan } = me.data;
    return (
      <>
        {!PLAN_LIMITS[plan].deposits && (
          // The API asks no deposit outside Pro; the saved terms stay for later.
          <p
            role="status"
            className="mb-4 rounded-xl bg-secondary px-4 py-3 text-sm"
          >
            Tu plan no incluye seña: las reservas nuevas se confirman solas. Lo
            que guardaste queda para cuando pases a Pro, y las señas que ya
            estaban pendientes siguen igual.
          </p>
        )}
        <DepositSettingsForm
          // Remount on every saved state, so the switch and the reset of the
          // hidden terms compare against what is really saved.
          key={[
            professional.depositMode,
            professional.depositAmount,
            professional.transferAlias,
            account.holdMinutes,
          ].join("|")}
          defaultValues={{
            depositMode: professional.depositMode,
            depositAmount: professional.depositAmount,
            transferAlias: professional.transferAlias,
            holdMinutes: account.holdMinutes,
          }}
          isPending={save.isPending}
          onSubmit={(values) =>
            save.mutate({ ...values, savedMode: professional.depositMode })
          }
        />
      </>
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
