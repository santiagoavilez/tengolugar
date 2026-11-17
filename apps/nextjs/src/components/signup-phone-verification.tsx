"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";

import { errorMessage } from "~/lib/trpc-error";
import { PhoneCodeForm } from "./phone-code-form";

export interface SignupPhoneProof {
  proofToken: string;
  expiresAt: Date;
  trialAvailable: boolean;
}

/**
 * What a barber form needs to prove a WhatsApp; the container builds it from
 * tRPC (`usePhoneCodePort`). `required` is undefined while it is not known.
 */
export interface PhoneCodePort {
  required: boolean | undefined;
  unavailable: boolean;
  request(phone: string): Promise<unknown>;
  verify(phone: string, code: string): Promise<SignupPhoneProof>;
}

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error && "data" in error && error.data
    ? errorMessage(error as Parameters<typeof errorMessage>[0])
    : fallback;

export function SignupPhoneVerification({
  phone,
  port,
  onVerified,
}: {
  phone: string | null;
  port: PhoneCodePort;
  onVerified: (proof: SignupPhoneProof) => void;
}) {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const run = async (work: () => Promise<void>, fallback: string) => {
    setPending(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(messageOf(e, fallback));
    } finally {
      setPending(false);
    }
  };
  const send = () => {
    if (!phone) return;
    void run(async () => {
      await port.request(phone);
      setSent(true);
    }, "No pudimos enviar el código. Probá de nuevo.");
  };

  if (!sent)
    return (
      <div className="flex flex-col gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={!phone || pending}
          onClick={send}
        >
          Enviar código
        </Button>
        {error && <p role="alert">{error}</p>}
      </div>
    );

  return (
    <PhoneCodeForm
      embedded
      isPending={pending}
      error={error}
      onVerify={(code) => {
        if (!phone) return;
        void run(
          async () => onVerified(await port.verify(phone, code)),
          "No pudimos verificar tu WhatsApp. Probá de nuevo.",
        );
      }}
      onResend={send}
      onChangePhone={() => {
        setSent(false);
        setError(undefined);
      }}
      submitLabel="Verificar WhatsApp"
    />
  );
}
