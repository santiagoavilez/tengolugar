/** Pure access and plan rules shared by the API (enforcement) and the web (banner, limits). */

const DAY_MS = 86_400_000;
/** The panel warns this many days before `accessUntil`. */
const EXPIRING_DAYS = 5;
/** Paid access keeps its plan this many days after `accessUntil`; a trial gets none. */
const GRACE_DAYS = 10;
/** What "+30 días" in /admin adds (`admin.repository` `extendAccess`, in SQL). */
export const ACCESS_PERIOD_DAYS = 30;
/** A new account's trial, with Pro limits. */
export const TRIAL_DAYS = 14;

export type AccessStatus = "trial" | "active" | "suspended";
/** `free`: the trial or paid access lapsed, so the account runs on Free; `expired`: suspended. */
export type AccessState = "ok" | "expiring" | "grace" | "free" | "expired";
/** What the owner sells; stored on the account. Free is derived, never stored. */
export type PaidPlan = "basico" | "pro";
export type Plan = "free" | PaidPlan;

export interface AccountAccess {
  accessStatus: AccessStatus;
  accessUntil: Date;
}

/**
 * Where an account stands. `daysLeft` is negative once `accessUntil` passed.
 * Only `expired` (a suspended account) blocks anything: the panel turns
 * read-only and the public page stops taking bookings. A lapsed account is
 * `free` and keeps working with the Free limits.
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
  if (account.accessStatus === "trial") return { state: "free", daysLeft };
  if (msLeft >= -GRACE_DAYS * DAY_MS) return { state: "grace", daysLeft };
  return { state: "free", daysLeft };
};

export const isAccessBlocked = (account: AccountAccess, now: Date) =>
  getAccessState(account, now).state === "expired";

/** The plan whose limits apply now: a running trial is Pro, a lapsed or suspended account Free. */
export const planOf = (
  account: AccountAccess & { plan: PaidPlan },
  now: Date,
): Plan => {
  const { state } = getAccessState(account, now);
  if (state === "free" || state === "expired") return "free";
  return account.accessStatus === "trial" ? "pro" : account.plan;
};

/**
 * Limits per plan, the one source of truth: WhatsApp messages per UTC calendar
 * month, copilot USD per professional per calendar month in Buenos Aires.
 */
export const PLAN_LIMITS = {
  free: { whatsapp: 0, copilotUsd: 0.5, galleryPhotos: 3, deposits: false },
  basico: { whatsapp: 80, copilotUsd: 1, galleryPhotos: 6, deposits: false },
  pro: { whatsapp: 200, copilotUsd: 1, galleryPhotos: 12, deposits: true },
} as const satisfies Record<
  Plan,
  {
    whatsapp: number;
    copilotUsd: number;
    galleryPhotos: number;
    deposits: boolean;
  }
>;

export const PLAN_LABELS = {
  free: "Free",
  basico: "Básico",
  pro: "Pro",
} as const satisfies Record<Plan, string>;
