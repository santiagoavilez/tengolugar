/** Pure access rules shared by the API (enforcement) and the web (banner). */

const DAY_MS = 86_400_000;
/** The panel warns this many days before `accessUntil`. */
const EXPIRING_DAYS = 5;
/** Everything keeps working this many days after `accessUntil`. */
const GRACE_DAYS = 3;
/** What "+30 días" in /admin adds. */
export const ACCESS_PERIOD_DAYS = 30;

export type AccessStatus = "trial" | "active" | "suspended";
export type AccessState = "ok" | "expiring" | "grace" | "expired";

export interface AccountAccess {
  accessStatus: AccessStatus;
  accessUntil: Date;
}

/**
 * Where an account stands. `daysLeft` is negative once `accessUntil` passed.
 * Only `expired` blocks anything: the panel turns read-only and the public
 * page stops taking bookings.
 */
export const getAccessState = (
  account: AccountAccess,
  now: Date,
): { state: AccessState; daysLeft: number } => {
  const msLeft = account.accessUntil.getTime() - now.getTime();
  const daysLeft = Math.ceil(msLeft / DAY_MS) || 0; // `|| 0`: no -0
  if (account.accessStatus === "suspended")
    return { state: "expired", daysLeft };
  if (msLeft > EXPIRING_DAYS * DAY_MS) return { state: "ok", daysLeft };
  if (msLeft >= 0) return { state: "expiring", daysLeft };
  if (msLeft >= -GRACE_DAYS * DAY_MS) return { state: "grace", daysLeft };
  return { state: "expired", daysLeft };
};

export const isAccessExpired = (account: AccountAccess, now: Date) =>
  getAccessState(account, now).state === "expired";

/** "+30 días": from the later of now and `accessUntil`, so paid days are never lost. */
export const extendAccessUntil = (accessUntil: Date, now: Date) =>
  new Date(
    Math.max(now.getTime(), accessUntil.getTime()) +
      ACCESS_PERIOD_DAYS * DAY_MS,
  );
