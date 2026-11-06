import webpush from "web-push";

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
export type PushResult = { ok: true } | { ok: false; gone: boolean };

/** Port: how the push module reaches a device (web-push is the adapter). */
export interface PushSenderPort {
  send: (device: PushDevice, notice: PushNotice) => Promise<PushResult>;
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
  ): Promise<PushResult> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`push exceeded ${timeoutMs}ms`)),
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
          { vapidDetails: keys, TTL: DAY_SECONDS },
        ),
        timeout,
      ]);
      return { ok: true };
    } catch (error: unknown) {
      const status = (error as { statusCode?: number } | null)?.statusCode;
      return { ok: false, gone: status === 404 || status === 410 };
    } finally {
      clearTimeout(timer);
    }
  };

  return { send };
};
