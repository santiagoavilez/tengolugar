import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

import { formatPrice } from "~/lib/service-format";
import { DepositExpiryMessage } from "./deposit-expiry-message";

const countdown = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export function DepositProof(props: {
  amount: number;
  late?: boolean;
  alias: string | null;
  secondsLeft: number | null;
  received: boolean;
  reactivated?: boolean;
  replacing: boolean;
  onReplace?: () => void;
  selected: boolean;
  previewUrl: string | null;
  pdfName: string | undefined;
  sending: boolean;
  error: string | undefined;
  copyMessage: string | undefined;
  onCopy: () => void;
  onSelect: (file: File | null) => void;
  onSend: () => void;
}) {
  if (props.received)
    return (
      <>
        <p role="status">
          {props.reactivated
            ? "Recibimos tu comprobante, tu turno sigue en pie"
            : "Recibimos tu comprobante, el profesional lo va a revisar"}
        </p>
        {props.onReplace && (
          <Button type="button" variant="outline" onClick={props.onReplace}>
            Cambiar comprobante
          </Button>
        )}
      </>
    );

  if (props.secondsLeft === 0) return <DepositExpiryMessage />;

  return (
    <section
      aria-label="Seña por transferencia"
      className="flex flex-col gap-4 rounded-xl border p-4"
    >
      {!props.late && !props.replacing && (
        <>
          <div>
            <p className="text-sm text-muted-foreground">Monto de la seña</p>
            <p className="text-xl font-semibold">{formatPrice(props.amount)}</p>
          </div>
          {props.alias ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">
                  Alias de destino
                </p>
                <p className="break-all font-medium">{props.alias}</p>
              </div>
              <Button type="button" variant="outline" onClick={props.onCopy}>
                Copiar alias
              </Button>
            </div>
          ) : (
            <p>
              No transfieras: el alias no está disponible. Si ya transferiste,
              podés enviar el comprobante.
            </p>
          )}
          {props.copyMessage && <p role="status">{props.copyMessage}</p>}
          {props.alias && (
            <p className="text-sm">
              Transferí ese monto al alias y enviá el comprobante acá.
            </p>
          )}
        </>
      )}
      {props.secondsLeft !== null && (
        <p className="text-sm">
          Horario reservado por{" "}
          <span role="timer" className="font-semibold tabular-nums">
            {countdown(props.secondsLeft)}
          </span>
        </p>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSend();
        }}
      >
        <label htmlFor="deposit-proof-file" className="text-sm font-medium">
          Comprobante de la transferencia
        </label>
        <Input
          id="deposit-proof-file"
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
          aria-describedby="deposit-proof-formats"
          disabled={props.sending}
          onChange={(event) => props.onSelect(event.target.files?.[0] ?? null)}
        />
        <p id="deposit-proof-formats" className="text-sm text-muted-foreground">
          Elegí un archivo JPG, PNG, WebP o PDF de hasta 4 MB.
        </p>
        {props.pdfName && <p className="break-all text-sm">{props.pdfName}</p>}
        {props.previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- A local blob URL never goes through the image optimizer.
          <img
            src={props.previewUrl}
            alt="Vista previa del comprobante"
            className="mx-auto max-h-56 max-w-full rounded-lg object-contain"
          />
        )}
        {props.error && (
          <p role="alert" className="text-sm text-destructive">
            {props.error}
          </p>
        )}
        <Button type="submit" disabled={props.sending || !props.selected}>
          {props.sending ? "Enviando comprobante…" : "Enviar comprobante"}
        </Button>
      </form>
    </section>
  );
}
