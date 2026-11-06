"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";

import type { PushSupport } from "./push";
import { useTRPC } from "~/trpc/react";
import { browserPushEnv, pushSupport, urlBase64ToUint8Array } from "./push";
import { errorMessage } from "./trpc-error";

export type PushStatus =
  | "loading"
  | "unsupported"
  | "needs-install"
  /** The server has no VAPID keys: push is off for everyone. */
  | "unavailable"
  /** Checking failed (network, API): retryable, not "push is off". */
  | "error"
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

const failure = (e: unknown, fallback: string) =>
  e instanceof Error ? errorMessage(e) : fallback;

/**
 * Push notices for the device the barber is on. Adapted from Fulbbo's hook
 * (ADR 0005): the VAPID key comes from the API, not a hardcoded fallback, and
 * every step reports a typed status instead of console logs. Browser support
 * is read after mount, so the server and the first client render agree.
 */
export function usePushNotifications() {
  const trpc = useTRPC();
  const [support, setSupport] = useState<PushSupport | null>(null);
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
    const found = pushSupport(browserPushEnv());
    setSupport(found);
    if (found !== "supported") return;
    setPermission(Notification.permission);
    let alive = true;
    void registration()
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => alive && setSubscribed(!!sub))
      .catch(() => alive && setSubscribed(false));
    return () => {
      alive = false;
    };
  }, []);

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
      setError(failure(e, "No pudimos activar los avisos. Probá de nuevo."));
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
        // Browser first: once it holds no subscription, nothing can revive
        // the server row (resync finds nothing) and the next send to it gets
        // a 410 that deactivates it, even if the server step below fails.
        await sub.unsubscribe();
        setSubscribed(false);
        await unsubscribe.mutateAsync({ endpoint: sub.endpoint });
      }
      setSubscribed(false);
    } catch (e) {
      setError(failure(e, "No pudimos desactivar los avisos. Probá de nuevo."));
    } finally {
      setIsWorking(false);
    }
  }, [unsubscribe]);

  const { refetch } = publicKey;
  const retry = useCallback(() => void refetch(), [refetch]);

  const status: PushStatus =
    support === null
      ? "loading"
      : support !== "supported"
        ? support
        : permission === "denied"
          ? "denied"
          : publicKey.isError
            ? "error"
            : publicKey.isPending || subscribed === null
              ? "loading"
              : !key
                ? "unavailable"
                : subscribed && permission === "granted"
                  ? "on"
                  : "off";

  return { status, isWorking, error, enable, disable, retry };
}

/**
 * Re-registers this browser's current subscription with the API whenever the
 * barber opens the agenda. Browsers rotate push endpoints on their own; this
 * catches a rotation the next time the app is opened (shortcut: no
 * `pushsubscriptionchange` route, so pushes stop until then).
 */
export function usePushResync() {
  const trpc = useTRPC();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(
      pushSupport(browserPushEnv()) === "supported" &&
        Notification.permission === "granted",
    );
  }, []);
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
