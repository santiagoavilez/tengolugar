"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import { env } from "~/env";
import { useTRPC } from "~/trpc/react";
import { OnboardingForm } from "./onboarding-form";
import { ProfileSummary } from "./profile-summary";

// Public-link host shown in the preview; the app URL when configured.
const linkHost = env.NEXT_PUBLIC_APP_URL
  ? new URL(env.NEXT_PUBLIC_APP_URL).host
  : "turnobarberia.com";

export function AgendaContainer() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const me = useQuery(trpc.account.me.queryOptions());
  const onboard = useMutation(
    trpc.account.onboard.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: trpc.account.me.queryKey() }),
    }),
  );

  if (me.isPending) return <Skeleton className="h-64 w-full" />;
  if (me.isError)
    return (
      <p role="alert" className="text-destructive">
        No pudimos cargar tu cuenta. Probá de nuevo en un rato.
      </p>
    );

  if (!me.data)
    return (
      <>
        <h1 className="text-2xl font-bold">Creá tu cuenta</h1>
        <OnboardingForm
          linkHost={linkHost}
          isPending={onboard.isPending}
          errorMessage={onboard.error?.message}
          onSubmit={(values) => onboard.mutate(values)}
        />
      </>
    );

  const { account, professional } = me.data;
  return (
    <>
      <h1 className="text-2xl font-bold">Tu agenda</h1>
      <ProfileSummary
        name={professional.name}
        slug={professional.slug}
        timezone={account.timezone}
        linkHost={linkHost}
        locationName={account.locationName}
        locationAddress={account.locationAddress}
      />
    </>
  );
}
