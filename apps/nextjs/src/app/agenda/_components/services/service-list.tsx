import {
  EyeNoneIcon,
  EyeOpenIcon,
  Pencil1Icon,
  PlusIcon,
  ScissorsIcon,
} from "@radix-ui/react-icons";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";

import { formatDuration, formatPrice } from "~/lib/service-format";

export interface ServiceItem {
  id: string;
  name: string;
  durationMin: number;
  price: number;
  isActive: boolean;
}

// Active first; the API already sorts by name and sort() is stable.
const activeFirst = (services: readonly ServiceItem[]) =>
  [...services].sort((a, b) => Number(b.isActive) - Number(a.isActive));

export function ServiceList(props: {
  services: readonly ServiceItem[];
  isDemo?: boolean;
  onAdd: () => void;
  onEdit: (service: ServiceItem) => void;
  onToggleActive: (service: ServiceItem, isActive: boolean) => void;
  /** A toggle is in flight: ignore further taps until it settles. */
  isToggling?: boolean;
}) {
  if (props.services.length === 0)
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed p-8 text-center">
        <span
          aria-hidden
          className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <ScissorsIcon className="size-5" />
        </span>
        <p className="text-sm text-muted-foreground">
          {props.isDemo
            ? "En la demo no se pueden cambiar los servicios."
            : "Agregá tu primer servicio: corte, barba, corte + barba… Tus clientes van a elegirlo al reservar."}
        </p>
        {!props.isDemo && (
          <Button onClick={props.onAdd}>
            <PlusIcon aria-hidden />
            Agregar servicio
          </Button>
        )}
      </div>
    );

  return (
    <>
      <div className="flex justify-end">
        {props.isDemo ? (
          <p className="text-sm text-muted-foreground">
            En la demo no se pueden cambiar los servicios.
          </p>
        ) : (
          <Button onClick={props.onAdd}>
            <PlusIcon aria-hidden />
            Agregar servicio
          </Button>
        )}
      </div>
      <ul aria-label="Tus servicios" className="space-y-3">
        {activeFirst(props.services).map((service) => (
          <li
            key={service.id}
            className={cn(
              "space-y-3 rounded-xl border bg-card p-4 shadow-sm",
              !service.isActive && "bg-muted/50 shadow-none",
            )}
          >
            <div
              className={cn(
                "flex items-start justify-between gap-3",
                !service.isActive && "text-muted-foreground",
              )}
            >
              <div className="min-w-0 space-y-0.5">
                <h2 className="truncate font-semibold">{service.name}</h2>
                <p className="text-sm">
                  <span>{formatDuration(service.durationMin)}</span>
                  <span aria-hidden> · </span>
                  <span>{formatPrice(service.price)}</span>
                </p>
              </div>
              {!service.isActive && <Badge variant="outline">Inactivo</Badge>}
            </div>
            {!service.isActive && (
              <p className="text-xs text-muted-foreground">
                Tus clientes no lo ven al reservar.
              </p>
            )}
            {!props.isDemo && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Editar ${service.name}`}
                  onClick={() => props.onEdit(service)}
                >
                  <Pencil1Icon aria-hidden />
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={props.isToggling}
                  aria-label={`${service.isActive ? "Desactivar" : "Reactivar"} ${service.name}`}
                  onClick={() =>
                    props.onToggleActive(service, !service.isActive)
                  }
                >
                  {service.isActive ? (
                    <EyeNoneIcon aria-hidden />
                  ) : (
                    <EyeOpenIcon aria-hidden />
                  )}
                  {service.isActive ? "Desactivar" : "Reactivar"}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
