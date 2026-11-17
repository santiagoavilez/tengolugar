"use client";

import { useMutation, useQuery } from "@tanstack/react-query";

import type { PhoneCodePort } from "./signup-phone-verification";
import { useTRPC } from "~/trpc/react";

/** Container side of the barber WhatsApp code: tRPC behind `PhoneCodePort`. */
export function usePhoneCodePort(): PhoneCodePort {
  const trpc = useTRPC();
  const config = useQuery(trpc.account.phoneCodeRequired.queryOptions());
  const request = useMutation(trpc.account.requestPhoneCode.mutationOptions());
  const verify = useMutation(trpc.account.verifyPhoneCode.mutationOptions());
  return {
    required: config.data,
    unavailable: config.isError,
    request: (whatsapp) => request.mutateAsync({ whatsapp }),
    verify: (whatsapp, code) => verify.mutateAsync({ whatsapp, code }),
  };
}
