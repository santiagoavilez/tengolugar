const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * A notice this device shows at most once a week, remembered under `key`:
 * due when never seen, or seen a week ago or more. localStorage, not
 * sessionStorage: on iPhone every visit from a link starts a new session, so
 * a session flag would show it every time. Missing or unreadable storage
 * counts as never seen.
 */
export const weeklyNotice = (key: string) => ({
  due: (now: number) => {
    try {
      const seen = Number(localStorage.getItem(key));
      return !Number.isFinite(seen) || now - seen >= WEEK;
    } catch {
      return true;
    }
  },
  markSeen: (now: number) => {
    try {
      localStorage.setItem(key, String(now));
    } catch {
      // Not remembering only means the notice may show again.
    }
  },
});
