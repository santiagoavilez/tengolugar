import { weeklyNotice } from "./weekly-notice";

export const { due: installNoticeDue, markSeen: markInstallNoticeSeen } =
  weeklyNotice("turno:install-notice");
