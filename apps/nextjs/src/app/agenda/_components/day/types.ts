import type { ExceptionKind } from "~/lib/schedule-exceptions";

export interface DayBooking {
  id: string;
  kind: "appointment" | "block";
  status: string;
  startsAt: Date;
  endsAt: Date;
  note: string | null;
  clientName: string | null;
  clientPhone: string | null;
  service: { id: string; name: string; durationMin: number } | null;
  /** The day-before reminder; absent where the view does not need it. */
  reminder?: DayReminder;
}

/**
 * Sent (and how), on its way by push, waiting for the barber's WhatsApp, or
 * not due (booked under 48 h ahead without push).
 */
export type DayReminder =
  | {
      state: "sent";
      channel: "push" | "whatsapp_manual" | "whatsapp_api";
      sentAt: Date;
    }
  | { state: "push" | "pending" | "short_lead" };

export interface DayException {
  id: string;
  kind: ExceptionKind;
  startsAt: Date;
  endsAt: Date;
  note: string | null;
}

export interface BookableService {
  id: string;
  name: string;
  durationMin: number;
}
