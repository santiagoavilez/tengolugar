"use client";

import { useEffect, useRef, useState } from "react";

import { normalizeArgentineWhatsapp } from "@acme/db";

import type {
  PhoneCodePort,
  SignupPhoneProof,
} from "./signup-phone-verification";

/** Proof state for the WhatsApp a barber form holds; a changed number drops it. */
export function useSignupPhone(
  port: PhoneCodePort,
  whatsapp: string,
  originalPhone?: string,
) {
  const phone = normalizeArgentineWhatsapp(whatsapp);
  const currentPhone = useRef(phone);
  currentPhone.current = phone;
  const [verified, setVerified] = useState<{
    phone: string;
    proof: SignupPhoneProof;
  } | null>(null);
  useEffect(() => {
    setVerified(null);
  }, [phone]);
  const proof =
    verified?.phone === phone && verified.proof.expiresAt.getTime() > Date.now()
      ? verified.proof
      : null;
  const changed =
    !originalPhone || phone !== normalizeArgentineWhatsapp(originalPhone);
  const required = port.required === true && changed;
  return {
    port,
    phone,
    proof,
    required,
    blocked:
      changed &&
      (port.unavailable || port.required === undefined || (required && !proof)),
    error: port.unavailable
      ? "No pudimos comprobar la verificación de WhatsApp. Probá de nuevo."
      : undefined,
    onVerified: (result: SignupPhoneProof) => {
      if (phone && currentPhone.current === phone)
        setVerified({ phone, proof: result });
    },
  };
}
