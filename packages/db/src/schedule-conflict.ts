/** A booking and a schedule exception cannot occupy the same active range. */
export class ScheduleConflictError extends Error {
  override name = "ScheduleConflictError";
}
