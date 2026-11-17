// Env is read here, not in the Next app: this package has no access to `~/env`.

/** True only for the Clerk users listed in `ADMIN_USER_IDS` (comma separated). */
export const isAdminUser = (clerkUserId: string): boolean =>
  (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(clerkUserId);
