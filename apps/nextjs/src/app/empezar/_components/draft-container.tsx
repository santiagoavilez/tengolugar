"use client";

import { useEffect, useState } from "react";

import type { OnboardingDraft } from "~/lib/onboarding-draft";
import { PageLoader } from "~/app/_components/page-loader";
import { readDraft, saveDraft } from "~/lib/onboarding-draft";
import { DraftForm } from "./draft-form";

const getStorage = () => window.localStorage;

export function DraftContainer({ linkHost }: { linkHost: string }) {
  const [draft, setDraft] = useState<OnboardingDraft | null>();

  useEffect(() => {
    const result = readDraft(getStorage);
    setDraft(result.status === "valid" ? result.draft : null);
  }, []);

  if (draft === undefined) return <PageLoader />;

  return (
    <DraftForm
      initialDraft={draft}
      linkHost={linkHost}
      onSave={(checkpoint) => saveDraft(getStorage, checkpoint)}
    />
  );
}
