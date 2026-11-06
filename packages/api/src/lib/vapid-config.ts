import type { VapidKeys } from "./web-push-sender";

const NAMES = [
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
] as const;

/**
 * Push needs all three VAPID variables. None set = push is off on purpose
 * (silent); only some set = a misconfigured deployment, so say which are
 * missing instead of turning push off without a trace.
 */
export const vapidKeysFromEnv = (
  env: Partial<Record<(typeof NAMES)[number], string | undefined>>,
  warn: (message: string) => void = (message) => console.warn(message),
): VapidKeys | null => {
  const missing = NAMES.filter((name) => !env[name]);
  if (missing.length === NAMES.length) return null;
  if (missing.length > 0) {
    warn(
      `push is off: ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing (set all three VAPID variables or none)`,
    );
    return null;
  }
  return {
    publicKey: env.VAPID_PUBLIC_KEY ?? "",
    privateKey: env.VAPID_PRIVATE_KEY ?? "",
    subject: env.VAPID_SUBJECT ?? "",
  };
};
