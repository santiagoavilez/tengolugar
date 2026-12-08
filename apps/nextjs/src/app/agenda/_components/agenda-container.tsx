"use client";

import { useEffect, useMemo, useState } from "react";
import { captureException } from "@sentry/nextjs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { PageLoader } from "~/app/_components/page-loader";
import { usePhoneCodePort } from "~/components/use-phone-code-port";
import { clearDraft, hydrateDraft, readDraft } from "~/lib/onboarding-draft";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "./agenda-nav";
import { AgendaViews } from "./agenda-views";
import { AgendaCopilotContainer } from "./copilot/agenda-copilot-container";
import { DraftNotice } from "./draft-notice";
import { OnboardingForm } from "./onboarding-form";
import { cloudName, linkHost } from "./public-config";

const getStorage = () => window.localStorage;

export function AgendaContainer(props: { agendaCopilotEnabled?: boolean }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const me = useQuery(trpc.account.me.queryOptions());
  const createService = useMutation(trpc.service.create.mutationOptions());
  const setWeekly = useMutation(trpc.schedule.setWeekly.mutationOptions());
  const [showDraftNotice, setShowDraftNotice] = useState(false);
  const [draftName, setDraftName] = useState<string | null>();
  const needsOnboarding = me.data === null;
  const hasAccount = !!me.data;

  // A draft only seeds a new account; an existing one never imports it.
  useEffect(() => {
    if (hasAccount) clearDraft(getStorage, captureException);
  }, [hasAccount]);

  useEffect(() => {
    if (!needsOnboarding) return;
    const result = readDraft(getStorage);
    setDraftName(result.status === "valid" ? result.draft.name : null);
  }, [needsOnboarding]);

  const onboard = useMutation(
    trpc.account.onboard.mutationOptions({
      onSuccess: async () => {
        const imported = await hydrateDraft({
          getStorage,
          createService: createService.mutateAsync,
          setWeekly: setWeekly.mutateAsync,
          report: captureException,
        });
        if (imported) setShowDraftNotice(true);
        await queryClient.invalidateQueries({
          queryKey: trpc.account.me.queryKey(),
        });
      },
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

  if (me.isPending || (needsOnboarding && draftName === undefined))
    return <PageLoader />;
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
          initialName={draftName ?? undefined}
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
      {showDraftNotice && (
        <DraftNotice onDismiss={() => setShowDraftNotice(false)} />
      )}
      <AgendaNav current="agenda" />
      {/* Room for the fixed AgendaNav; the onboarding has no nav, so no padding.
          The copilot star floats higher, so it needs more. */}
      <div className={props.agendaCopilotEnabled ? "pb-52" : "pb-28"}>
        {props.agendaCopilotEnabled && <AgendaCopilotContainer />}
        <AgendaViews
          timeZone={me.data.account.timezone}
          slotStepMin={me.data.account.slotStepMin}
        />
      </div>
    </>
  );
}
