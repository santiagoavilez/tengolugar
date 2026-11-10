/**
 * The service worker registration once its worker is active. `register()`
 * resolves while the worker is still installing on a first visit, and
 * `pushManager.subscribe` rejects with "no active Service Worker" until then.
 * `ready` never rejects: a failed install (the offline page precache) would
 * leave the caller spinning, so it gives up after 10 seconds.
 */
export const pushRegistration = async () => {
  await navigator.serviceWorker.register("/sw.js");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("Service worker did not activate")),
      10_000,
    );
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
};

export type PushSupport = "supported" | "unsupported" | "needs-install";

/**
 * Whether this browser can receive push. Safari on iPhone only exposes the
 * Push API to an app added to the home screen, so there the answer is
 * "install first" rather than "unsupported".
 */
export const pushSupport = (env: {
  userAgent: string;
  standalone: boolean;
  maxTouchPoints: number;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}): PushSupport => {
  // iPadOS Safari reports a Mac user agent; touch points tell it from a Mac.
  const isIos =
    /iPhone|iPad|iPod/.test(env.userAgent) ||
    (env.userAgent.includes("Macintosh") && env.maxTouchPoints > 1);
  if (isIos && !env.standalone) return "needs-install";
  return env.hasServiceWorker && env.hasPushManager && env.hasNotification
    ? "supported"
    : "unsupported";
};

/** What `pushSupport` needs, read from the running browser. */
export const browserPushEnv = () => ({
  userAgent: navigator.userAgent,
  standalone:
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true,
  maxTouchPoints: navigator.maxTouchPoints,
  hasServiceWorker: "serviceWorker" in navigator,
  hasPushManager: "PushManager" in window,
  hasNotification: "Notification" in window,
});

/** VAPID public keys travel as base64url; `pushManager.subscribe` wants bytes. */
export const urlBase64ToUint8Array = (
  base64Url: string,
): Uint8Array<ArrayBuffer> => {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
};

/**
 * Whether a browser subscription was made with this VAPID public key. After a
 * key change the old subscription can no longer receive pushes. A browser that
 * does not report the key is trusted, so it is not asked to subscribe forever.
 */
export const usesKey = (
  subscription: { options: { applicationServerKey: ArrayBuffer | null } },
  base64Url: string,
) => {
  const current = subscription.options.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  const wanted = urlBase64ToUint8Array(base64Url);
  return (
    bytes.length === wanted.length && bytes.every((b, i) => b === wanted[i])
  );
};

/**
 * The browser's push subscription for `key`, reusing the one this device
 * already has (the barber's notices on the same phone share it): only a
 * subscription made with an old key is replaced.
 */
export const browserSubscription = async (key: string) => {
  const reg = await pushRegistration();
  const current = await reg.pushManager.getSubscription();
  if (current && usesKey(current, key)) return current;
  if (current) await current.unsubscribe();
  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key),
  });
};
