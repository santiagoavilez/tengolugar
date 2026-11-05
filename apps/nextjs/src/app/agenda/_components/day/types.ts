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
}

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
