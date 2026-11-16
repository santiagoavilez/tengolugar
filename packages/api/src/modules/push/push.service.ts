import { TRPCError } from "@trpc/server";

import type { PushNotice, PushSenderPort } from "../../lib/web-push-sender";
import type { DeviceInput, PushRepository } from "./push.repository";
import { UnconfirmedSendError } from "../../lib/unconfirmed-send-error";

export interface PushServiceDeps {
  repository: Pick<PushRepository, "upsert" | "deactivate" | "listActive">;
  /** null = VAPID keys not configured: the feature is off. */
  sender: PushSenderPort | null;
  publicKey: string | null;
  log?: (message: string, error: unknown) => void;
}

/** Tells the barber about something; never throws, never blocks for long. */
export type BarberNotifier = (
  accountId: string,
  professionalId: string,
  notice: PushNotice,
) => Promise<void>;

export const createPushService = ({
  repository,
  sender,
  publicKey,
  log = (message, error) => console.error(message, error),
}: PushServiceDeps) => {
  const subscribe = async (
    accountId: string,
    professionalId: string,
    device: DeviceInput,
  ) => {
    if (!sender)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Las notificaciones no están disponibles",
      });
    const saved = await repository.upsert(accountId, professionalId, device);
    if (saved) return;
    // Never seen from a real browser (keys live as long as the endpoint), so
    // it is either tampering or a browser bug: refuse loudly, not silently.
    log(
      "push: subscribe refused, endpoint held with other keys",
      device.endpoint,
    );
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "No pudimos activar las notificaciones en este dispositivo. Probá de nuevo.",
    });
  };

  const unsubscribe = (
    accountId: string,
    professionalId: string,
    endpoint: string,
  ) => repository.deactivate(accountId, professionalId, endpoint);

  // Housekeeping after a delivered push must never turn it into an error.
  const dropGone = async (
    accountId: string,
    professionalId: string,
    endpoint: string,
  ) => {
    try {
      await repository.deactivate(accountId, professionalId, endpoint);
    } catch (error) {
      log("push: could not deactivate a dropped device", error);
    }
  };

  const notifyBarber: BarberNotifier = async (
    accountId,
    professionalId,
    notice,
  ) => {
    if (!sender) return;
    try {
      const devices = await repository.listActive(accountId, professionalId);
      await Promise.all(
        devices.map(async (device) => {
          // Per device, so one timeout cannot cut the others short.
          const result = await sender.send(device, notice).catch((error) => {
            if (!(error instanceof UnconfirmedSendError)) throw error;
            // The push may still arrive: keep the device.
            log("push: send unconfirmed", error);
            return null;
          });
          if (!result || result.ok) return;
          log("push: send failed", result.error);
          if (result.gone)
            await dropGone(accountId, professionalId, device.endpoint);
        }),
      );
    } catch (error) {
      log("push: could not notify the barber", error);
    }
  };

  return {
    publicKey: () => publicKey,
    subscribe,
    unsubscribe,
    notifyBarber,
  };
};
export type PushService = ReturnType<typeof createPushService>;
