"use client";

import { useState } from "react";
import { SignOutButton } from "@clerk/nextjs";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@acme/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import { DemoStrip } from "~/app/_components/demo-strip";
import { usePushNotifications } from "~/lib/use-push-notifications";
import { useTRPC } from "~/trpc/react";
import { NotificationBell } from "../notifications/notification-bell";
import { PushSettings } from "../push-settings";
import { PushButton } from "./push-button";

/**
 * Top bar of every agenda screen. For a barber with an account it carries the
 * push state, so turning notices on is never more than one tap away; before
 * onboarding (or if the account fails to load) it offers to sign out.
 */
export function AgendaTopBar() {
  const trpc = useTRPC();
  const me = useQuery(trpc.account.me.queryOptions());

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between px-5">
        <span className="flex items-center gap-2 font-bold">
          <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground"
          >
            T
          </span>
          Turnos
        </span>
        {me.data?.isDemo ? (
          // Push is refused for the shared demo session: offer the way out.
          <SignOutButton redirectUrl="/">
            <Button variant="ghost" size="sm">
              Salir
            </Button>
          </SignOutButton>
        ) : me.data ? (
          <PushControl />
        ) : me.isSuccess || me.isError ? (
          // No account (or it failed to load): signing out must stay reachable.
          <SignOutButton redirectUrl="/">
            <Button variant="ghost" size="sm">
              Cerrar sesión
            </Button>
          </SignOutButton>
        ) : null}
      </div>
      {me.data?.isDemo && <DemoStrip where="panel" />}
    </header>
  );
}

/**
 * Once notices are on, the bell takes the push button's place (turning them
 * off moves to the notifications page); until then both are shown.
 */
function PushControl() {
  const push = usePushNotifications();
  const [open, setOpen] = useState(false);

  if (push.status === "on")
    return (
      <div className="flex items-center gap-1">
        <NotificationBell />
      </div>
    );

  return (
    <div className="flex items-center gap-1">
      <PushButton
        status={push.status}
        isWorking={push.isWorking}
        failed={!!push.error}
        onEnable={() => void push.enable()}
        onOpenDetails={() => setOpen(true)}
      />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-4 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="space-y-1 pr-12 pt-2">
            <SheetTitle>Avisos de turnos</SheetTitle>
            <SheetDescription>En este celular</SheetDescription>
          </div>
          <PushSettings
            status={push.status}
            isWorking={push.isWorking}
            error={push.error}
            onEnable={() => void push.enable()}
            onDisable={() => void push.disable()}
            onRetry={push.retry}
          />
        </SheetContent>
      </Sheet>
      <NotificationBell />
    </div>
  );
}
