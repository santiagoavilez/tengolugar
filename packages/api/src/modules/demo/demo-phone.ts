import { isDemoUser } from "../../lib/demo";
import { DEMO_SEED_PHONES } from "./demo-seed";

export const DEMO_PHONE_MASK_CHAR = "•";

/** Masks visitor-entered phones on the demo account; seeded contacts stay readable. */
export function visiblePhone(
  phone: string,
  clerkUserId: string | null | undefined,
): string;
export function visiblePhone(
  phone: string | null,
  clerkUserId: string | null | undefined,
): string | null;
export function visiblePhone(
  phone: string | null,
  clerkUserId: string | null | undefined,
): string | null {
  if (!phone || !isDemoUser(clerkUserId) || DEMO_SEED_PHONES.has(phone))
    return phone;
  const mask = DEMO_PHONE_MASK_CHAR.repeat(4);
  return phone.length > 4 ? `${phone.slice(0, -4)}${mask}` : mask;
}
