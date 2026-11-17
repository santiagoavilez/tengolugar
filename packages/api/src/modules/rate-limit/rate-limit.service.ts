import { TRPCError } from "@trpc/server";

export interface RateLimitRule {
  /** Names the counter: rules with different names never share hits. */
  name: string;
  /** Hits allowed per IP (or per user) in one window. */
  limit: number;
}

/** Every rule counts in fixed one-hour windows. */
const WINDOW_MS = 60 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

/**
 * Per-IP limits of the public mutations. Booking creation is tighter: a real
 * client rarely books more than once or twice an hour. Other rules stay
 * generous because mobile carriers put many clients behind one address.
 */
export const RATE_LIMITS = {
  bookingCreate: { name: "bookingCreate", limit: 5 },
  bookingCodeRequest: { name: "bookingCodeRequest", limit: 10 },
  bookingCodeVerify: { name: "bookingCodeVerify", limit: 30 },
  bookingCancel: { name: "bookingCancel", limit: 20 },
  waitlistJoin: { name: "waitlistJoin", limit: 20 },
  reminderDevice: { name: "reminderDevice", limit: 30 },
  demoSession: { name: "demoSession", limit: 20 },
  // Per signed-in user (`userRateLimitedProcedure`): a barber needs one or two
  // codes to sign up; each send is a paid WhatsApp message.
  signupCodeRequest: { name: "signupCodeRequest", limit: 5 },
  signupCodeVerify: { name: "signupCodeVerify", limit: 20 },
} satisfies Record<string, RateLimitRule>;

export interface RateLimitRepository {
  hit(key: string, windowStart: Date): Promise<number>;
  deleteBefore(moment: Date): Promise<number>;
}

/**
 * The visitor's address. Vercel overwrites `x-forwarded-for` with the real
 * client IP, so a visitor cannot forge it there; behind any other proxy this
 * must be revisited.
 */
export const clientIp = (headers: Headers | undefined): string | null => {
  const first = headers?.get("x-forwarded-for")?.split(",")[0]?.trim();
  // An empty header is no address either.
  if (!first) return null;
  return first;
};

export const createRateLimitService = (deps: {
  repository: RateLimitRepository;
  now: () => Date;
}) => ({
  /** Counts one hit; throws TOO_MANY_REQUESTS once the IP is over the rule. */
  check: async (rule: RateLimitRule, ip: string | null): Promise<void> => {
    const windowStart = new Date(
      Math.floor(deps.now().getTime() / WINDOW_MS) * WINDOW_MS,
    );
    let count: number;
    try {
      // No IP = one shared counter, so a missing header is never a way around.
      count = await deps.repository.hit(
        `${rule.name}:${ip ?? "unknown"}`,
        windowStart,
      );
    } catch (error) {
      // A broken counter must not become a way around the limits.
      console.error("rate limit unavailable", error);
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "No pudimos procesar el pedido. Probá de nuevo en un momento.",
      });
    }
    if (count > rule.limit)
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Demasiados intentos. Probá de nuevo más tarde.",
      });
  },

  /** For the daily cron: drops counters nobody reads any more. */
  purge: (): Promise<number> =>
    deps.repository.deleteBefore(new Date(deps.now().getTime() - RETENTION_MS)),
});
