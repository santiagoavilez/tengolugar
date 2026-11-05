import { slugProblem } from "@acme/db/onboarding-rules";

/**
 * The only unauthenticated app pages besides the static ones: `/{slug}` (a
 * barber's booking page) and `/reserva/{token}` (a client's own booking).
 *
 * Fail closed: a reserved word (every app route is one, enforced by a test),
 * anything that is not a plain slug (uppercase, encoded, spaces) and any deeper
 * path stay behind the login. Imported from the `onboarding-rules` subpath, not
 * the `@acme/db` barrel, to keep the middleware bundle free of the schema.
 */
export const isPublicBookingPath = (pathname: string): boolean => {
  const segments = pathname.split("/").filter(Boolean);
  const [first, second] = segments;
  if (segments.length === 1 && first) return slugProblem(first) === null;
  return segments.length === 2 && first === "reserva" && !!second;
};
