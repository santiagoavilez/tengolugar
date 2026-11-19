"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { PageLoader } from "~/app/_components/page-loader";
import { usePhoneCodePort } from "~/components/use-phone-code-port";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "./agenda-nav";
import { AgendaViews } from "./agenda-views";
import { OnboardingForm } from "./onboarding-form";
import { cloudName, linkHost } from "./public-config";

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

  const phoneCode = usePhoneCodePort();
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

  if (me.isPending) return <PageLoader />;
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
          <h1 className="text-[1.75rem] font-extrabold">Creá tu cuenta</h1>
          <p className="text-muted-foreground">
            En 3 pasos tenés tu link para recibir turnos.
          </p>
        </div>
        <OnboardingForm
          phoneCode={phoneCode}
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

  return (
    <>
      <h1 className="text-[1.75rem] font-extrabold">Tu agenda</h1>
      <AgendaNav current="agenda" />
      {/* Room for the fixed AgendaNav; the onboarding has no nav, so no padding. */}
      <div className="pb-28">
        <AgendaViews
          timeZone={me.data.account.timezone}
          slotStepMin={me.data.account.slotStepMin}
        />
      </div>
    </>
  );
}
