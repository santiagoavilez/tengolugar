import { Button } from "@acme/ui/button";

/** What confirming will do, the last saving error and the two buttons. */
export function ProposalActions({
  historical,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  historical: boolean;
  pending: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      {historical ? (
        <p className="text-sm text-muted-foreground">
          Quedará como turno completado.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={pending}
          onClick={onCancel}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          className="h-11"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? "Guardando…" : "Confirmar"}
        </Button>
      </div>
    </>
  );
}
