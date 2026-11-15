"use client";

import { SignOutButton } from "@clerk/nextjs";

import { PageLoader } from "~/app/_components/page-loader";
import { AgendaNav } from "../agenda-nav";
import { useOnboardedAccount } from "../use-onboarded-account";
import { SettingsHub } from "./settings-hub";

export function SettingsContainer() {
  const { me } = useOnboardedAccount();

  return (
    <>
      <h1 className="text-[1.75rem] font-extrabold">Ajustes</h1>
      <AgendaNav current="ajustes" />
      {me.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tu cuenta. Probá de nuevo en un rato.
        </p>
      ) : !me.data ? (
        <PageLoader />
      ) : (
        <SettingsHub
          account={
            <SignOutButton redirectUrl="/">
              <button
                type="button"
                className="flex min-h-14 w-full items-center px-4 font-semibold text-destructive transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                Cerrar sesión
              </button>
            </SignOutButton>
          }
        />
      )}
    </>
  );
}
