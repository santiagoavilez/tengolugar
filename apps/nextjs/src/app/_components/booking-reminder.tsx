"use client";

import { useEffect, useState } from "react";
import { BellIcon, CheckIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";

import { Button } from "@acme/ui/button";

import {
  browserPushEnv,
  pushRegistration,
  pushSupport,
  urlBase64ToUint8Array,
  usesKey,
} from "~/lib/push";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";

export type ReminderState = "off" | "on" | "denied";

/** What the client sees: ask, confirmation, or why we cannot remind them. */
export function BookingReminderView(props: {
  state: ReminderState;
  isWorking: boolean;
  error?: string;
  onEnable: () => void;
  onDisable: () => void;
}) {
  return (
    <div className="space-y-2">
      {props.state === "off" && (
        <>
          <Button
            variant="outline"
            size="lg"
            className="h-14 w-full rounded-xl text-base font-bold"
            disabled={props.isWorking}
            onClick={props.onEnable}
          >
            <BellIcon />
            {props.isWorking ? "Activando…" : "Avisame el día anterior"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Te llega una notificación a este celular la noche anterior.
          </p>
        </>
      )}
      {props.state === "on" && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary p-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CheckIcon aria-hidden className="size-5 text-primary" />
            Te avisamos el día anterior
          </p>
          <Button
            variant="ghost"
            size="sm"
            disabled={props.isWorking}
            onClick={props.onDisable}
          >
            Desactivar
          </Button>
        </div>
      )}
      {props.state === "denied" && (
        <p className="text-center text-sm text-muted-foreground">
          Bloqueaste las notificaciones en este navegador, así que no podemos
          avisarte el día anterior.
        </p>
      )}
      {props.error && (
        <p role="alert" className="text-center text-sm text-destructive">
          {props.error}
        </p>
      )}
    </div>
  );
}

/**
 * The browser's push subscription for `key`, reusing the one this device
 * already has (the barber's notices on the same phone share it): only a
 * subscription made with an old key is replaced.
 */
const browserSubscription = async (key: string) => {
  const reg = await pushRegistration();
  const current = await reg.pushManager.getSubscription();
  if (current && usesKey(current, key)) return current;
  if (current) await current.unsubscribe();
  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key),
  });
};

function BookingReminderControls(props: { token: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const publicKey = useQuery(trpc.bookingReminder.publicKey.queryOptions());
  const status = useQuery({
    ...trpc.bookingReminder.status.queryOptions({ token: props.token }),
    retry: false,
  });
  const refresh = () =>
    queryClient.invalidateQueries(trpc.bookingReminder.status.pathFilter());
  const subscribe = useMutation(
    trpc.bookingReminder.subscribe.mutationOptions({ onSuccess: refresh }),
  );
  const unsubscribe = useMutation(
    trpc.bookingReminder.unsubscribe.mutationOptions({ onSuccess: refresh }),
  );
  const [denied, setDenied] = useState(
    () => Notification.permission === "denied",
  );
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string>();

  const key = publicKey.data;
  // No key (push off on the server) or no answer: show nothing, not a dead button.
  if (!key || !status.data) return null;

  const enable = async () => {
    setIsWorking(true);
    setError(undefined);
    try {
      // The browser asks only now, after the client chose to be reminded.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setDenied(permission === "denied");
        return;
      }
      const sub = await browserSubscription(key);
      const json = sub.toJSON();
      await subscribe.mutateAsync({
        token: props.token,
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      });
    } catch (e) {
      setError(
        // Browser errors (DOMException) carry English, technical text.
        isTRPCClientError(e)
          ? errorMessage(e)
          : "No pudimos activar el aviso. Probá de nuevo.",
      );
    } finally {
      setIsWorking(false);
    }
  };

  // Only the server row goes: the browser subscription may serve other bookings.
  const disable = () => {
    setError(undefined);
    unsubscribe.mutate(
      { token: props.token },
      {
        onError: () =>
          setError("No pudimos desactivar el aviso. Probá de nuevo."),
      },
    );
  };

  return (
    <BookingReminderView
      state={denied ? "denied" : status.data.on ? "on" : "off"}
      isWorking={isWorking || unsubscribe.isPending}
      error={error}
      onEnable={() => void enable()}
      onDisable={disable}
    />
  );
}

/**
 * "Avisame el día anterior" for the booking `token` opens. Renders nothing
 * where the browser cannot receive push (an iPhone without the app installed
 * included): there is no way to remind the client there.
 */
export function BookingReminder(props: { token: string }) {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    // No Push API (old browsers, iPhone outside the installed app): hide.
    if (!("PushManager" in window)) return;
    setSupported(pushSupport(browserPushEnv()) === "supported");
  }, []);
  return supported ? <BookingReminderControls token={props.token} /> : null;
}
