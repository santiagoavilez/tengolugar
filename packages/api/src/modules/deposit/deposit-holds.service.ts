import type { PushNotice, PushSenderPort } from "../../lib/web-push-sender";
import type { DepositHoldRepository } from "./deposit-holds.repository";
import { UnconfirmedSendError } from "../../lib/unconfirmed-send-error";
import { depositState, transitionDeposit } from "./deposit-transition";

type Hold = Awaited<ReturnType<DepositHoldRepository["listExpiring"]>>[number];
const MINUTE_MS = 60_000;
const REMINDER_SCAN_BUDGET_MS = 12_000;
const MAX_REMINDER_BATCHES = 8;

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
    const result = {
      expired: 0,
      expirySent: 0,
      remindersSent: 0,
      missedReminders: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
    };

    const send = async (
      hold: Hold,
      status: "pending_deposit" | "expired",
      notice: PushNotice,
      expiresAt?: Date,
    ) => {
      if (!sender) return false;
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const device = await repository.findDevice(hold, status);
          if (!device) return false;
          if (expiresAt && expiresAt <= now()) {
            if (attempt === 0) result.missedReminders++;
            else result.failed++;
            return false;
          }
          const { endpoint, p256dh, auth } = device;
          const delivery = await sender.send(
            { endpoint, p256dh, auth },
            notice,
          );
          if (delivery.ok) return true;
          if (delivery.gone && (await repository.dropDevice(hold, device)))
            result.dropped++;
          // No new claim: retry only explicit transient rejections, not
          // transport errors or ambiguous delivery (including timeouts).
          if (
            attempt === 0 &&
            !delivery.gone &&
            /^status (429|500|503)$/.test(delivery.error)
          )
            continue;
          result.failed++;
          return false;
        }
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

    const expire = async (hold: Hold, current: Date) => {
      try {
        const status = transitionDeposit(depositState(hold), "expire");
        if (status !== "expired") return;
        const expired = await repository.expire(hold, current, status);
        if (!expired) return;
        result.expired++;
        if (
          expired.awaitingReminder &&
          (await repository.findDevice(hold, status))
        )
          result.missedReminders++;
        if (
          hold.token &&
          (await send(hold, status, {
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
    };

    const remind = async (hold: Hold) => {
      if (!hold.device || !hold.holdExpiresAt || !hold.token) return;
      try {
        const current = now();
        if (!(await repository.claimReminder(hold, hold.device, current)))
          return;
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
        if (
          await send(
            hold,
            "pending_deposit",
            {
              title: "Seña pendiente",
              body: `Te quedan ${minutes} min para mandar la seña de tu turno del ${date} con ${business}. Si no, se libera el lugar.`,
              url: `/reserva/${hold.token}`,
            },
            hold.holdExpiresAt,
          )
        )
          result.remindersSent++;
      } catch {
        result.failed++;
        log("deposit holds: reminder claim failed");
      }
    };

    const drainReminders = async () => {
      if (!sender) return;
      const stopAt = performance.now() + REMINDER_SCAN_BUDGET_MS;
      let cursor: Parameters<DepositHoldRepository["listDue"]>[1];
      for (
        let batch = 0;
        batch < MAX_REMINDER_BATCHES && performance.now() < stopAt;
        batch++
      ) {
        const due = await repository.listDue(now(), cursor);
        const last = due.at(-1);
        if (!last?.holdExpiresAt) break;
        await Promise.all(due.map(remind));
        cursor = { deadline: last.holdExpiresAt, id: last.id };
      }
    };

    const expireBatch = async () => {
      const current = now();
      const expiring = await repository.listExpiring(current);
      await Promise.all(expiring.map((hold) => expire(hold, current)));
    };
    await Promise.all([expireBatch(), drainReminders()]);
    return result;
  };
