"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";

import { PageLoader } from "~/app/_components/page-loader";
import { usePhoneCodePort } from "~/components/use-phone-code-port";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "./agenda-nav";
import { PhotoUpload } from "./photo-upload";
import { ProfileEditForm } from "./profile-edit-form";
import { ProfileSummary } from "./profile-summary";
import { cloudName, linkHost } from "./public-config";
import { SettingsHeader } from "./settings/settings-header";
import { useOnboardedAccount } from "./use-onboarded-account";

/** Server errors carry a Spanish message; network errors ("Failed to fetch") do not. */
const userMessage = (
  error: { message: string; data?: unknown } | null,
  fallback: string,
) => (error ? (error.data ? error.message : fallback) : undefined);

export function ProfileContainer() {
  const trpc = useTRPC();
  const phoneCode = usePhoneCodePort();
  const queryClient = useQueryClient();
  const { me } = useOnboardedAccount();
  const [editing, setEditing] = useState(false);
  // Remounting the picker drops an unsaved preview and shows the stored photo again.
  const [photoKey, setPhotoKey] = useState(0);

  const refreshMe = () =>
    queryClient.invalidateQueries({ queryKey: trpc.account.me.queryKey() });
  const signPhoto = useMutation(trpc.account.signPhotoUpload.mutationOptions());
  // The photo is saved as soon as it is uploaded. If that save fails, the upload
  // stays in Cloudinary unused: deleting it from here could race a save the
  // server is still finishing and leave the barber with no photo at all.
  const updatePhoto = useMutation(
    trpc.account.updatePhoto.mutationOptions({
      onSuccess: () => {
        toast.success("Foto actualizada");
        void refreshMe();
      },
      onError: (error) => {
        toast.error(
          userMessage(error, "No pudimos guardar la foto. Probá de nuevo."),
        );
        setPhotoKey((key) => key + 1);
      },
    }),
  );
  const editProfile = useMutation(
    trpc.account.editProfile.mutationOptions({
      onSuccess: async () => {
        await refreshMe();
        setEditing(false);
        toast.success("Perfil actualizado");
      },
    }),
  );

  const content = () => {
    if (me.isError)
      return (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu perfil. Probá de nuevo en un rato.
        </p>
      );
    if (!me.data) return <PageLoader />;
    const { account, professional } = me.data;

    if (editing)
      return (
        <div className="space-y-8">
          <PhotoUpload
            key={photoKey}
            disabled={updatePhoto.isPending}
            publicId={professional.photoPublicId}
            cloudName={cloudName}
            signUpload={() => signPhoto.mutateAsync()}
            onUploaded={(photoPublicId) =>
              updatePhoto.mutate({ photoPublicId })
            }
          />
          <ProfileEditForm
            phoneCode={phoneCode}
            defaultValues={{
              name: professional.name,
              // Stored as 549 + 10 digits; the barber types the 10 digits.
              whatsapp: professional.whatsapp?.slice(3) ?? "",
              locationAddress: account.locationAddress ?? "",
              city: account.city ?? "",
              province: account.province ?? "",
              locationName: account.locationName ?? "",
              bio: professional.bio ?? "",
              depositAmount: professional.depositAmount ?? null,
              transferAlias: professional.transferAlias ?? null,
            }}
            publicLink={`${linkHost}/${professional.slug}`}
            onSubmit={(values) => editProfile.mutate(values)}
            onCancel={() => {
              editProfile.reset();
              setEditing(false);
            }}
            isPending={editProfile.isPending}
            submitError={userMessage(
              editProfile.error,
              "No pudimos guardar los cambios. Probá de nuevo.",
            )}
          />
        </div>
      );

    return (
      <div className="space-y-6">
        <ProfileSummary
          name={professional.name}
          slug={professional.slug}
          linkHost={linkHost}
          whatsapp={professional.whatsapp}
          photoPublicId={professional.photoPublicId}
          cloudName={cloudName}
          bio={professional.bio}
          locationName={account.locationName}
          locationAddress={account.locationAddress}
          city={account.city}
          province={account.province}
        />
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => setEditing(true)}
        >
          Editar perfil
        </Button>
      </div>
    );
  };

  return (
    <>
      <SettingsHeader
        title="Perfil"
        back={{ href: "/agenda/pagina", label: "Mi página" }}
      />
      <AgendaNav current="pagina" />
      {content()}
    </>
  );
}
