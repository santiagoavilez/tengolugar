"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { PLAN_LIMITS } from "@acme/db/access-rules";
import { toast } from "@acme/ui/toast";

import { PageLoader } from "~/app/_components/page-loader";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { cloudName } from "../public-config";
import { SettingsHeader } from "../settings/settings-header";
import { useOnboardedAccount } from "../use-onboarded-account";
import { GalleryGrid } from "./gallery-grid";
import { GalleryPicker } from "./gallery-picker";

export function GalleryContainer() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { me, notOnboarded } = useOnboardedAccount();
  // The API rejects accounts that never onboarded, so wait for the check.
  const photos = useQuery(
    trpc.gallery.list.queryOptions(undefined, { enabled: !!me.data }),
  );

  const maxPhotos = me.data ? PLAN_LIMITS[me.data.plan].galleryPhotos : 0;

  const refresh = () =>
    queryClient.invalidateQueries(trpc.gallery.pathFilter());
  const onError = (error: Parameters<typeof errorMessage>[0]) =>
    toast.error(errorMessage(error));

  const signUpload = useMutation(trpc.gallery.signUpload.mutationOptions());
  const add = useMutation(
    trpc.gallery.add.mutationOptions({
      onSuccess: async () => {
        toast.success("Foto agregada");
        await refresh();
      },
      onError,
    }),
  );
  const remove = useMutation(
    trpc.gallery.remove.mutationOptions({
      onSuccess: async () => {
        toast.success("Foto borrada");
        await refresh();
      },
      onError,
    }),
  );

  return (
    <>
      <SettingsHeader
        title="Fotos"
        back={{ href: "/agenda/pagina", label: "Mi página" }}
      />
      <AgendaNav current="pagina" />
      {me.isError || photos.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tus fotos. Probá de nuevo en un rato.
        </p>
      ) : photos.isPending || me.isPending || notOnboarded ? (
        <PageLoader />
      ) : (
        <>
          {photos.data.length < maxPhotos && (
            <GalleryPicker
              sign={() => signUpload.mutateAsync()}
              onUploaded={(publicId) => add.mutate({ publicId })}
              disabled={add.isPending}
            />
          )}
          <GalleryGrid
            photos={photos.data}
            max={maxPhotos}
            cloudName={cloudName}
            isRemoving={remove.isPending}
            onRemove={(photo) => remove.mutate({ id: photo.id })}
          />
        </>
      )}
    </>
  );
}
