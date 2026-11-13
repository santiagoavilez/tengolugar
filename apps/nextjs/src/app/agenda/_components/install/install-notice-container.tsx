"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { installNoticeDue, markInstallNoticeSeen } from "~/lib/install-notice";
import { browserPushEnv, pushSupport } from "~/lib/push";
import { useTRPC } from "~/trpc/react";
import { InstallNotice } from "./install-notice";

/**
 * Opens the install notice on its own, once a week at most per device, only
 * where it is true: an iPhone browser tab (push needs the installed app there)
 * of a barber with an account. Android and desktop get push without
 * installing, and the demo refuses push, so they never see it.
 */
export function InstallNoticeContainer() {
  const trpc = useTRPC();
  const me = useQuery(trpc.account.me.queryOptions());
  const [open, setOpen] = useState(false);
  const eligible = !!me.data && !me.data.isDemo;

  useEffect(() => {
    if (!eligible) return;
    if (pushSupport(browserPushEnv()) !== "needs-install") return;
    if (installNoticeDue(Date.now())) setOpen(true);
  }, [eligible]);

  const close = () => {
    markInstallNoticeSeen(Date.now());
    setOpen(false);
  };

  return <InstallNotice open={open} onClose={close} />;
}
