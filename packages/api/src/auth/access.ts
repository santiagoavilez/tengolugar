import { TRPCError } from "@trpc/server";

import type { AccountAccess } from "@acme/db/access-rules";
import { isAccessBlocked } from "@acme/db/access-rules";

/** The `reason` the web reads (`error.data.reason`) to show the read-only notice. */
export const ACCESS_EXPIRED = "ACCESS_EXPIRED";

export class AccessExpiredError extends Error {
  readonly reason = ACCESS_EXPIRED;
  constructor() {
    super("Account access expired");
  }
}

export const accessExpiredError = () =>
  new TRPCError({
    code: "FORBIDDEN",
    message:
      "Tu cuenta está en solo lectura. Escribinos por WhatsApp para seguir.",
    cause: new AccessExpiredError(),
  });

/** What a client sees when the business behind a public page stopped paying. */
export const agendaUnavailableError = () =>
  new TRPCError({
    code: "FORBIDDEN",
    message: "Agenda no disponible por el momento, contactá al negocio",
    cause: new AccessExpiredError(),
  });

/**
 * The one access rule, over the paying `Account`: an expired account is
 * read-only. Every procedure that resolves an account (the individual barber's
 * now, a shop's later) calls it, so the rule is never re-implemented.
 */
export const assertAccess = (
  access: AccountAccess,
  type: "query" | "mutation" | "subscription",
  now: Date,
) => {
  if (type === "mutation" && isAccessBlocked(access, now))
    throw accessExpiredError();
};
