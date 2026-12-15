import { weeklyNotice } from "./weekly-notice";

/** The "estás en el plan Free" banner, closed for a week at a time. */
export const { due: freeNoticeDue, markSeen: markFreeNoticeSeen } =
  weeklyNotice("turno:free-notice");
