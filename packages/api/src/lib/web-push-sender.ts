import webpush from "web-push";

import { UnconfirmedSendError } from "./unconfirmed-send-error";

export interface PushDevice {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** What the service worker shows: `url` is where a tap takes the barber. */
export interface PushNotice {
  title: string;
  body: string;
  url: string;
}

/** `gone`: the push service dropped this device (404/410); stop sending to it. */
export type PushResult =
  { ok: true } | { ok: false; gone: boolean; error: string };

/** Port: how the push module reaches a device (web-push is the adapter). */
export interface PushSenderPort {
  /** `ttlSeconds`: how long the push service keeps an undelivered notice (default one day). */
  send: (
    device: PushDevice,
    notice: PushNotice,
    options?: { ttlSeconds?: number },
  ) => Promise<PushResult>;
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  /** `mailto:` or https contact the push services can reach. */
  subject: string;
}

const DAY_SECONDS = 24 * 60 * 60;

/**
 * Adapted from Fulbbo's `sendPushToDevice` (ADR 0005). The VAPID keys travel
 * per call instead of through web-push's global `setVapidDetails`, and the
 * wait is bounded: web-push has no cancellation, so a slow push service is
 * abandoned (the request may still land) instead of delaying the booking.
 */
export const createWebPushSender = (
  keys: VapidKeys,
  options: { timeoutMs?: number } = {},
): PushSenderPort => {
  const timeoutMs = options.timeoutMs ?? 3000;

  const send = async (
    device: PushDevice,
    notice: PushNotice,
    options: { ttlSeconds?: number } = {},
  ): Promise<PushResult> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new UnconfirmedSendError("Push", `push exceeded ${timeoutMs}ms`),
          ),
        timeoutMs,
      );
    });
    try {
      await Promise.race([
        webpush.sendNotification(
          {
            endpoint: device.endpoint,
            keys: { p256dh: device.p256dh, auth: device.auth },
          },
          JSON.stringify(notice),
          { vapidDetails: keys, TTL: options.ttlSeconds ?? DAY_SECONDS },
        ),
        timeout,
      ]);
      return { ok: true };
    } catch (error: unknown) {
      // Reuse the reminder's unconfirmed type: a late push may still arrive.
      if (error instanceof UnconfirmedSendError) throw error;
      const status = (error as { statusCode?: number } | null)?.statusCode;
      return {
        ok: false,
        gone: status === 404 || status === 410,
        // Keep the status so a 401/403 (wrong VAPID key) shows in the logs.
        error:
          status !== undefined
            ? `status ${status}`
            : error instanceof Error
              ? error.message
              : String(error),
      };
    } finally {
      clearTimeout(timer);
    }
  };

  return { send };
};
