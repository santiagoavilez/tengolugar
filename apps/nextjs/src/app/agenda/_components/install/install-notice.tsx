import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";

/** Tells an iPhone user that notices only reach the app added to the home screen. */
export function InstallNotice(props: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
        <DialogHeader>
          <DialogTitle>Instalá la app para recibir avisos</DialogTitle>
          <DialogDescription>
            En iPhone, los avisos de turnos nuevos y cancelados solo llegan a la
            app instalada en tu pantalla de inicio.
          </DialogDescription>
        </DialogHeader>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
          <li>Abrí tu agenda en Safari.</li>
          <li>Tocá “Compartir”, después “Agregar a inicio” y confirmá.</li>
          <li>Abrí la app desde el ícono y activá los avisos.</li>
        </ol>
        <DialogFooter>
          <Button onClick={props.onClose}>Entendido</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
