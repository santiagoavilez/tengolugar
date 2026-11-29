/** Pure onboarding rules shared by the API (authority) and the web form (feedback). */

export const SLUG_MAX_LENGTH = 40;
/** The one slug format: lowercase letters, digits and hyphens. */
export const SLUG_PATTERN = /^[a-z0-9-]+$/;
export const BIO_MAX_LENGTH = 280;

/** Slugs that collide with app routes or are held for future ones. */
export const RESERVED_SLUGS: readonly string[] = [
  "agenda",
  "sign-in",
  "sign-up",
  "api",
  "offline",
  "admin",
  "app",
  "manifest.json",
  "robots.txt",
  "sitemap.xml",
  "sw.js",
  "_next",
  "ayuda",
  "precios",
  "terminos",
  "privacidad",
  "cuenta",
  "perfil",
  // Public client booking link: /reserva/<token>.
  "reserva",
  // Future shop pages: /barberia/{shop}/barbero/{barber} (ADR 0003).
  "barberia",
  // Entry to the demo panel (the demo barber's own page is /demo, a seeded slug).
  "probar",
  "empezar",
];

/** "Manuel Pérez" -> "manuel-perez": accents stripped, spaces to hyphens. */
export const slugify = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/, "");

/** Format and reserved-word check; uniqueness needs the database. */
export const slugProblem = (slug: string): "invalid" | "reserved" | null => {
  if (!SLUG_PATTERN.test(slug) || slug.length > SLUG_MAX_LENGTH)
    return "invalid";
  return RESERVED_SLUGS.includes(slug) ? "reserved" : null;
};

/**
 * Argentine mobile -> `wa.me` form: "549" + area code + number (10 digits).
 * Accepts spaces, dashes, "+54", "9" and a leading "0". Returns null when it
 * does not reduce to 10 digits (e.g. the local "15" is still there).
 */
export const normalizeArgentineWhatsapp = (input: string): string | null => {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("54")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 11 && digits.startsWith("9")) digits = digits.slice(1);
  return /^[1-9]\d{9}$/.test(digits) ? `549${digits}` : null;
};

/**
 * The demo barber's public link (`/demo`). Unlike a reserved word it IS a
 * public booking page, so it is not in RESERVED_SLUGS; new barbers just
 * cannot take it (the nightly reset refuses to overwrite a real owner).
 */
export const DEMO_SLUG = "demo";

/** `slugProblem` for a new barber: also refuses the demo's own link. */
export const signupSlugProblem = (
  slug: string,
): "invalid" | "reserved" | null =>
  slugProblem(slug) ?? (slug === DEMO_SLUG ? "reserved" : null);
