"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";
import { toast } from "@acme/ui/toast";

import type { ServiceFormValues } from "./service-form-dialog";
import type { ServiceItem } from "./service-list";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { SettingsHeader } from "../settings/settings-header";
import { ServiceFormDialog } from "./service-form-dialog";
import { ServiceList } from "./service-list";

/** `null` = closed, `"new"` = creating, a service = editing it. */
type Editing = null | "new" | ServiceItem;

export function ServicesContainer() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const me = useQuery(trpc.account.me.queryOptions());
  // The API rejects accounts that never onboarded, so wait for the check.
  const services = useQuery(
    trpc.service.list.queryOptions(undefined, { enabled: !!me.data }),
  );
  const [editing, setEditing] = useState<Editing>(null);

  // Services belong to an onboarded barber; everyone else starts at /agenda.
  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.service.list.queryKey() });
  const onError = (error: Parameters<typeof errorMessage>[0]) =>
    toast.error(errorMessage(error));

  const create = useMutation(
    trpc.service.create.mutationOptions({
      onSuccess: async () => {
        setEditing(null);
        toast.success("Servicio agregado");
        await refresh();
      },
      onError,
    }),
  );
  const update = useMutation(
    trpc.service.update.mutationOptions({
      onSuccess: async () => {
        setEditing(null);
        toast.success("Cambios guardados");
        await refresh();
      },
      onError,
    }),
  );
  const setActive = useMutation(
    trpc.service.setActive.mutationOptions({
      onSuccess: async (_row, { isActive }) => {
        toast.success(
          isActive
            ? "Servicio reactivado: tus clientes ya lo ven"
            : "Servicio desactivado: tus clientes ya no lo ven",
        );
        await refresh();
      },
      onError,
    }),
  );

  const save = (values: ServiceFormValues) =>
    editing && editing !== "new"
      ? update.mutate({ id: editing.id, data: values })
      : create.mutate(values);

  return (
    <>
      <SettingsHeader title="Servicios" />
      <AgendaNav current="ajustes" />
      {me.isError || services.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tus servicios. Probá de nuevo en un rato.
        </p>
      ) : services.isPending || me.isPending || notOnboarded ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <ServiceList
          services={services.data}
          isDemo={me.data?.isDemo ?? false}
          onAdd={() => setEditing("new")}
          onEdit={setEditing}
          isToggling={setActive.isPending}
          onToggleActive={(service, isActive) =>
            setActive.mutate({ id: service.id, isActive })
          }
        />
      )}
      <ServiceFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        service={editing && editing !== "new" ? editing : undefined}
        isPending={create.isPending || update.isPending}
        onSubmit={save}
      />
    </>
  );
}
