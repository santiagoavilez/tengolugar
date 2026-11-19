import { Button } from "@acme/ui/button";

export function DeploymentUpdate(props: { onUpdate: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-3 bg-secondary px-4 py-2 text-sm text-secondary-foreground"
    >
      <span>
        Hay una nueva versión. Guardá tus cambios antes de actualizar.
      </span>
      <Button type="button" size="sm" onClick={props.onUpdate}>
        Actualizar
      </Button>
    </div>
  );
}
