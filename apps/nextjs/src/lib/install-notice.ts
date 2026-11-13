const KEY = "turno:install-notice";
const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether this device should see the install notice: never seen, or seen a
 * week ago or more. localStorage, not sessionStorage: on iPhone every visit
 * from a link starts a new session, so a session flag would show it every time.
 * Missing or unreadable storage counts as never seen.
 */
export const installNoticeDue = (now: number) => {
  try {
    const seen = Number(localStorage.getItem(KEY));
    return !Number.isFinite(seen) || now - seen >= WEEK;
  } catch {
    return true;
  }
};

export const markInstallNoticeSeen = (now: number) => {
  try {
    localStorage.setItem(KEY, String(now));
  } catch {
    // Not remembering only means the notice may show again.
  }
};
