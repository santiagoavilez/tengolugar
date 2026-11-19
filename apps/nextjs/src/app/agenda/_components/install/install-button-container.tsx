"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";
import { InstallButton } from "./install-button";

/**
 * The install button only once the barber has an account: in the onboarding
 * there are no bottom tabs, so it floated over the form, and its guide link
 * (`/agenda/ayuda`) sends a user without an account back to `/agenda`.
 */
export function InstallButtonContainer() {
  const trpc = useTRPC();
  const me = useQuery(trpc.account.me.queryOptions());

  if (!me.data) return null;
  return <InstallButton />;
}
