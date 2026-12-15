"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { env } from "~/env";
import { freeNoticeDue, markFreeNoticeSeen } from "~/lib/free-notice";
import { SITE } from "~/lib/site";
import { useTRPC } from "~/trpc/react";
import { AccessBanner } from "./access-banner";

/** The access notice of the signed-in barber's account; nothing for the demo. */
export function AccessBannerContainer() {
  const trpc = useTRPC();
  const me = useQuery(trpc.account.me.queryOptions());
  // Read after mount: the server render has no localStorage.
  const [freeDismissed, setFreeDismissed] = useState(false);
  useEffect(() => setFreeDismissed(!freeNoticeDue(Date.now())), []);
  if (!me.data || me.data.isDemo) return null;

  const { accessStatus, accessUntil } = me.data.account;
  return (
    <AccessBanner
      accessStatus={accessStatus}
      accessUntil={accessUntil}
      now={new Date()}
      whatsapp={env.NEXT_PUBLIC_ACCESS_WHATSAPP ?? SITE.whatsapp}
      freeDismissed={freeDismissed}
      onDismiss={() => {
        markFreeNoticeSeen(Date.now());
        setFreeDismissed(true);
      }}
    />
  );
}
