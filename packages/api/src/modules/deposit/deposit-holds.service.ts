import type { PushNotice, PushSenderPort } from "../../lib/web-push-sender";
import type { DepositHoldRepository } from "./deposit-holds.repository";
import { UnconfirmedSendError } from "../../lib/unconfirmed-send-error";
import { depositState, transitionDeposit } from "./deposit-transition";

type Hold = Awaited<ReturnType<DepositHoldRepository["listExpiring"]>>[number];
const MINUTE_MS = 60_000;

export const createDepositHoldJob =
  ({
    repository,
    sender,
    now = () => new Date(),
    log = (message: string) => console.error(message),
  }: {
    repository: DepositHoldRepository;
    sender: PushSenderPort | null;
    now?: () => Date;
    log?: (message: string) => void;
  }) =>
  async () => {
    const current = now();
    const result = {
      expired: 0,
      expirySent: 0,
      remindersSent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
    };
    const [expiring, due] = await Promise.all([
      repository.listExpiring(current),
      sender ? repository.listDue(current) : [],
    ]);

    const send = async (hold: Hold, notice: PushNotice) => {
      if (!sender || !hold.device) return false;
      const { endpoint, p256dh, auth } = hold.device;
      try {
        const delivery = await sender.send({ endpoint, p256dh, auth }, notice);
        if (delivery.ok) return true;
        if (delivery.gone && (await repository.dropDevice(hold, hold.device)))
          result.dropped++;
        result.failed++;
      } catch (error) {
        if (error instanceof UnconfirmedSendError) {
          result.unconfirmed++;
          log("deposit holds: push delivery unconfirmed; not retrying");
          return false;
        }
        result.failed++;
        log("deposit holds: push processing failed");
      }
      return false;
    };

    // Each list is bounded. Run both batches together so expiry push work
    // cannot delay the time-sensitive reminder claims.
    await Promise.all([
      ...expiring.map(async (hold) => {
        try {
          const status = transitionDeposit(depositState(hold), "expire");
          if (
            status !== "expired" ||
            !(await repository.expire(hold, current, status))
          )
            return;
          result.expired++;
          if (
            hold.token &&
            (await send(hold, {
              title: "La seña venció",
              body: "Se liberó tu reserva porque no recibimos la seña.",
              url: `/reserva/${hold.token}`,
            }))
          )
            result.expirySent++;
        } catch {
          result.failed++;
          log("deposit holds: expiry claim failed");
        }
      }),
      ...due.map(async (hold) => {
        if (!hold.device || !hold.holdExpiresAt || !hold.token) return;
        try {
          const minutes = Math.ceil(
            (hold.holdExpiresAt.getTime() - current.getTime()) / MINUTE_MS,
          );
          const date = new Intl.DateTimeFormat("es-AR", {
            day: "numeric",
            month: "numeric",
            timeZone: hold.timezone,
          }).format(hold.startsAt);
          const locationName = hold.businessName?.trim();
          const business = locationName?.length
            ? locationName
            : hold.professionalName;
          if (!(await repository.claimReminder(hold, hold.device, current)))
            return;
          if (
            await send(hold, {
              title: "Seña pendiente",
              body: `Te quedan ${minutes} min para mandar la seña de tu turno del ${date} con ${business}. Si no, se libera el lugar.`,
              url: `/reserva/${hold.token}`,
            })
          )
            result.remindersSent++;
        } catch {
          result.failed++;
          log("deposit holds: reminder claim failed");
        }
      }),
    ]);
    return result;
  };
