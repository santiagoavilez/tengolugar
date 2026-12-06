"use client";

import { useMutation } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";
import { AgendaCopilot } from "./agenda-copilot";

export function AgendaCopilotContainer() {
  const trpc = useTRPC();
  const ask = useMutation(trpc.booking.askSchedule.mutationOptions());

  return (
    <AgendaCopilot
      pending={ask.isPending}
      failed={ask.isError}
      result={ask.data}
      onAsk={(prompt) => ask.mutate({ prompt })}
    />
  );
}
