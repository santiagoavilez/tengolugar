export interface TimeRange {
  startsAt: Date;
  endsAt: Date;
}

/** One shift: minutes since local midnight, `endMinute` may be 1440. */
export interface WeeklyScheduleRow {
  /** 0 = Sunday ... 6 = Saturday. */
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

export interface BookingInput extends TimeRange {
  /** Booking status as stored (`confirmed`, `pending_deposit`, ...). */
  status: string;
  holdExpiresAt: Date | null;
}

export interface ProfessionalAvailabilityInput {
  /** Local calendar day, `YYYY-MM-DD`, in `timezone`. */
  date: string;
  /** IANA timezone of the account. */
  timezone: string;
  /** Account grid step in minutes. */
  slotStepMin: number;
  /** This barber's duration for the chosen service, in minutes. */
  durationMin: number;
  minLeadMinutes: number;
  /** Injected clock; the engine never reads the system time. */
  now: Date;
  weeklySchedule: WeeklyScheduleRow[];
  /** Already filtered by the caller: this barber's plus whole-shop ones. */
  exceptions: TimeRange[];
  bookings: BookingInput[];
}

export type Slot = TimeRange;

export interface AnyProfessionalInput {
  professionalId: string;
  price: number;
  availability: ProfessionalAvailabilityInput;
}

export interface SlotCandidate {
  professionalId: string;
  endsAt: Date;
  price: number;
}

export interface AnyProfessionalSlot {
  startsAt: Date;
  candidates: SlotCandidate[];
}
