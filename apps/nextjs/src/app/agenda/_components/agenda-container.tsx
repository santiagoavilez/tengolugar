"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";

import { env } from "~/env";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "./agenda-nav";
import { OnboardingForm } from "./onboarding-form";
import { ProfileSummary } from "./profile-summary";

// Public-link host shown in the preview; the app URL when configured.
const linkHost = env.NEXT_PUBLIC_APP_URL
  ? new URL(env.NEXT_PUBLIC_APP_URL).host
  : "turnobarberia.com";
const cloudName = env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;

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

  const signPhoto = useMutation(trpc.account.signPhotoUpload.mutationOptions());
  // The form reports the slug once typing pauses; only then do we ask the server.
  const [slug, setSlug] = useState("");
  const slugQuery = useQuery(
    trpc.account.checkSlug.queryOptions({ slug }, { enabled: slug !== "" }),
  );
  const slugCheck = slug && slugQuery.data ? { slug, ...slugQuery.data } : null;

  const submitError = useMemo(
    () =>
      onboard.error
        ? { message: onboard.error.message, code: onboard.error.data?.code }
        : undefined,
    [onboard.error],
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
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Creá tu cuenta</h1>
          <p className="text-muted-foreground">
            En 3 pasos tenés tu link para recibir turnos.
          </p>
        </div>
        <OnboardingForm
          linkHost={linkHost}
          cloudName={cloudName}
          signUpload={() => signPhoto.mutateAsync()}
          slugCheck={slugCheck}
          onSlugSettled={setSlug}
          isPending={onboard.isPending}
          submitError={submitError}
          onSubmit={(values) => onboard.mutate(values)}
        />
      </>
    );

  const { account, professional } = me.data;
  return (
    <>
      <h1 className="text-2xl font-bold">Tu agenda</h1>
      <AgendaNav current="inicio" />
      <ProfileSummary
        name={professional.name}
        slug={professional.slug}
        linkHost={linkHost}
        whatsapp={professional.whatsapp}
        photoPublicId={professional.photoPublicId}
        cloudName={cloudName}
        bio={professional.bio}
        locationName={account.locationName}
        locationAddress={account.locationAddress}
      />
    </>
  );
}
