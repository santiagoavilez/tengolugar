"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";
import { browserPushEnv, pushSupport, urlBase64ToUint8Array } from "./push";
import { errorMessage } from "./trpc-error";

export type PushStatus =
  | "loading"
  | "unsupported"
  | "needs-install"
  /** The server has no VAPID keys: push is off for everyone. */
  | "unavailable"
  | "denied"
  | "off"
  | "on";

const SW_URL = "/sw.js";

const registration = () => navigator.serviceWorker.register(SW_URL);

/** The fields the API stores, from a browser `PushSubscription`. */
const toDevice = (subscription: PushSubscription) => {
  const json = subscription.toJSON();
  return {
    endpoint: subscription.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
    userAgent: navigator.userAgent.slice(0, 500),
  };
};

const supported = () =>
  typeof window !== "undefined" && pushSupport(browserPushEnv());

/**
 * Push notices for the device the barber is on. Adapted from Fulbbo's hook
 * (ADR 0005): the VAPID key comes from the API, not a hardcoded fallback, and
 * every step reports a typed status instead of console logs.
 */
export function usePushNotifications() {
  const trpc = useTRPC();
  const support = supported();
  const publicKey = useQuery({
    ...trpc.push.publicKey.queryOptions(),
    enabled: support === "supported",
  });
  const subscribe = useMutation(trpc.push.subscribe.mutationOptions());
  const unsubscribe = useMutation(trpc.push.unsubscribe.mutationOptions());

  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | null>(
    null,
  );
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (support !== "supported") return;
    setPermission(Notification.permission);
    let alive = true;
    void registration()
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => alive && setSubscribed(!!sub))
      .catch(() => alive && setSubscribed(false));
    return () => {
      alive = false;
    };
  }, [support]);

  const key = publicKey.data;

  const enable = useCallback(async () => {
    if (!key) return;
    setIsWorking(true);
    setError(undefined);
    try {
      const granted = await Notification.requestPermission();
      setPermission(granted);
      if (granted !== "granted") return;
      const reg = await registration();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
      await subscribe.mutateAsync(toDevice(sub));
      setSubscribed(true);
    } catch (e) {
      setError(
        e instanceof Error
          ? errorMessage(e)
          : "No pudimos activar los avisos. Probá de nuevo.",
      );
    } finally {
      setIsWorking(false);
    }
  }, [key, subscribe]);

  const disable = useCallback(async () => {
    setIsWorking(true);
    setError(undefined);
    try {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        // Server first: if the browser part fails, nothing is sent anyway.
        await unsubscribe.mutateAsync({ endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setSubscribed(false);
    } catch (e) {
      setError(
        e instanceof Error
          ? errorMessage(e)
          : "No pudimos desactivar los avisos. Probá de nuevo.",
      );
    } finally {
      setIsWorking(false);
    }
  }, [unsubscribe]);

  const status: PushStatus =
    support !== "supported"
      ? support || "loading"
      : permission === "denied"
        ? "denied"
        : publicKey.isPending || subscribed === null
          ? "loading"
          : !key
            ? "unavailable"
            : subscribed && permission === "granted"
              ? "on"
              : "off";

  return { status, isWorking, error, enable, disable };
}

/**
 * Re-registers this browser's current subscription with the API whenever the
 * barber opens the agenda. Browsers rotate push endpoints on their own; this
 * catches a rotation the next time the app is opened (shortcut: no
 * `pushsubscriptionchange` route, so pushes stop until then).
 */
export function usePushResync() {
  const trpc = useTRPC();
  const support = supported();
  const ready =
    support === "supported" && Notification.permission === "granted";
  const publicKey = useQuery({
    ...trpc.push.publicKey.queryOptions(),
    enabled: ready,
  });
  const { mutate } = useMutation(trpc.push.subscribe.mutationOptions());
  const key = publicKey.data;

  useEffect(() => {
    if (!ready || !key) return;
    void registration()
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) mutate(toDevice(sub));
      })
      .catch(() => undefined);
  }, [ready, key, mutate]);
}
