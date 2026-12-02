"use client";

import { useEffect, useMemo, useState } from "react";

import type { RouterOutputs } from "@acme/api";

import { DepositProof } from "./deposit-proof";

type Deposit = NonNullable<RouterOutputs["publicBooking"]["get"]["deposit"]>;
export type LateProofOutcome = "reactivated" | "taken" | "follow_up";

const MAX_PROOF_BYTES = 4 * 1024 * 1024;
const UPLOAD_ERROR = "No pudimos subir el comprobante. Probá de nuevo.";

export function DepositProofContainer(props: {
  deposit: Deposit;
  token: string;
  late?: boolean;
  reactivated?: boolean;
  canReplace?: boolean;
  onChanged: (outcome?: LateProofOutcome) => void;
}) {
  const { deposit, token, onChanged } = props;
  // Device clock minus server clock, measured when the server answered.
  const serverNow = deposit.serverNow.getTime();
  // Recomputed per server answer (the page refetches every 30 s).
  const skew = useMemo(() => Date.now() - serverNow, [serverNow]);
  const [now, setNow] = useState(() => Date.now() - skew);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState<string>();
  const [copyMessage, setCopyMessage] = useState<string>();
  const received = !replacing && (deposit.proofUploaded || uploaded);
  const deadline =
    received || props.late || replacing
      ? undefined
      : deposit.holdExpiresAt?.getTime();
  const secondsLeft =
    deadline === undefined
      ? null
      : Math.max(0, Math.ceil((deadline - now) / 1000));
  const countingDown = secondsLeft !== null && secondsLeft > 0;
  // The device clock can run ahead of the server: reaching zero only asks the
  // server (onChanged); the form stays until it reports the hold expired.
  const previewFile = received ? null : file;
  const pdfFile =
    previewFile &&
    (previewFile.type === "application/pdf" || /\.pdf$/i.test(previewFile.name))
      ? previewFile
      : null;
  const previewImage = pdfFile ? null : previewFile;

  useEffect(() => {
    if (deadline === undefined || !countingDown) return;
    const tick = window.setInterval(() => {
      const current = Date.now() - skew;
      setNow(current);
      if (current < deadline) return;
      window.clearInterval(tick);
      onChanged();
    }, 1000);
    return () => window.clearInterval(tick);
  }, [countingDown, deadline, onChanged, skew]);

  useEffect(() => {
    if (!previewImage) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(previewImage);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [previewImage]);

  const selectFile = (nextFile: File | null) => {
    if (nextFile && nextFile.size > MAX_PROOF_BYTES) {
      setError("El comprobante no puede pesar más de 4 MB.");
      setFile(null);
      return;
    }
    setError(undefined);
    setFile(nextFile);
  };

  const copyAlias = async () => {
    if (!deposit.alias) return;
    try {
      await navigator.clipboard.writeText(deposit.alias);
      setCopyMessage("Alias copiado");
    } catch {
      setCopyMessage("No pudimos copiar el alias. Podés copiarlo manualmente.");
    }
  };

  const sendProof = async () => {
    if (!file || sending || received) return;
    const form = new FormData();
    form.set("token", token);
    form.set("file", file);
    setSending(true);
    setError(undefined);

    try {
      const response = await fetch("/api/deposit-proof", {
        method: "POST",
        body: form,
        redirect: "error",
      });
      const result: unknown = await response.json();
      if (
        response.ok &&
        result &&
        typeof result === "object" &&
        "ok" in result &&
        result.ok === true
      ) {
        setUploaded(true);
        setReplacing(false);
        setFile(null);
        const outcome = "outcome" in result ? result.outcome : undefined;
        onChanged(
          outcome === "reactivated" ||
            outcome === "taken" ||
            outcome === "follow_up"
            ? outcome
            : undefined,
        );
        return;
      }
      setError(
        result &&
          typeof result === "object" &&
          "message" in result &&
          typeof result.message === "string"
          ? result.message
          : UPLOAD_ERROR,
      );
      if (response.status === 412) onChanged();
    } catch {
      setError(UPLOAD_ERROR);
    } finally {
      setSending(false);
    }
  };

  return (
    <DepositProof
      amount={deposit.amount}
      late={props.late}
      alias={deposit.alias}
      secondsLeft={countingDown ? secondsLeft : null}
      received={received}
      reactivated={props.reactivated}
      replacing={replacing}
      onReplace={props.canReplace ? () => setReplacing(true) : undefined}
      selected={file !== null}
      previewUrl={previewImage ? previewUrl : null}
      pdfName={pdfFile?.name}
      sending={sending}
      error={error}
      copyMessage={copyMessage}
      onCopy={() => void copyAlias()}
      onSelect={selectFile}
      onSend={() => void sendProof()}
    />
  );
}
