import { DEMO_SEED_PHONES } from "../modules/demo/demo-seed";

// Env is read here, not in the Next app: this package has no access to `~/env`.

/** Clerk user id of the demo barber; null when the demo is off. */
export const demoUserId = (): string | null => {
  const id = process.env.DEMO_CLERK_USER_ID?.trim();
  if (!id) return null; // an empty variable is off too
  return id;
};

/** True only for the demo barber's session (never when the demo is off). */
export const isDemoUser = (clerkUserId: string | null | undefined): boolean => {
  const id = demoUserId();
  return !!id && clerkUserId === id;
};

/** Masks visitor-entered phones on the demo account so visitors never see each other's numbers; seeded phones stay readable. */
export const visiblePhone = (
  phone: string | null,
  clerkUserId: string | null | undefined,
): string | null => {
  if (!phone || !isDemoUser(clerkUserId) || DEMO_SEED_PHONES.has(phone))
    return phone;
  return phone.length > 4 ? `${phone.slice(0, -4)}••••` : "••••";
};
