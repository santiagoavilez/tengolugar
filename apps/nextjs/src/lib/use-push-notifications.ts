"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";

import type { PushSupport } from "./push";
import { useTRPC } from "~/trpc/react";
import {
  browserPushEnv,
  pushRegistration,
  pushSupport,
  urlBase64ToUint8Array,
  usesKey,
} from "./push";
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

// Browser errors (DOMException) carry English, technical text: show ours.
const failure = (e: unknown, fallback: string) =>
  isTRPCClientError(e) ? errorMessage(e) : fallback;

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

  /** This browser's subscription; undefined until read. */
  const [current, setCurrent] = useState<PushSubscription | null>();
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
    void pushRegistration()
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => alive && setCurrent(sub))
      .catch(() => alive && setCurrent(null));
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
      const reg = await pushRegistration();
      // A subscription made with an old key blocks subscribing with the new one.
      const old = await reg.pushManager.getSubscription();
      if (old && !usesKey(old, key)) await old.unsubscribe();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
      try {
        await subscribe.mutateAsync(toDevice(sub));
      } catch (e) {
        // Keep the browser in step with the server: no row, no subscription,
        // so a reload says "off" instead of a false "on".
        await sub.unsubscribe().catch(() => undefined);
        setCurrent(null);
        throw e;
      }
      setCurrent(sub);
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
      const reg = await pushRegistration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        // Browser first: once it holds no subscription, nothing can revive
        // the server row (resync finds nothing) and the next send to it gets
        // a 410 that deactivates it, even if the server step below fails.
        await sub.unsubscribe();
        setCurrent(null);
        await unsubscribe.mutateAsync({ endpoint: sub.endpoint });
      }
      setCurrent(null);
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
            : publicKey.isPending || current === undefined
              ? "loading"
              : !key
                ? "unavailable"
                : current && usesKey(current, key) && permission === "granted"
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
    void pushRegistration()
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        // A subscription made with an old key cannot receive pushes: the
        // barber turns notices on again from Perfil.
        if (sub && usesKey(sub, key)) mutate(toDevice(sub));
      })
      .catch(() => undefined);
  }, [ready, key, mutate]);
}
