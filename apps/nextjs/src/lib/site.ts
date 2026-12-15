/**
 * Public identity of the product, shown on the landing and the legal pages.
 * The brand is Tengo Lugar (tengolugar.com).
 */
/**
 * Launch offer for the first `spots` barbers: price frozen for `frozenMonths`
 * plus an in-person setup. `spotsLeft` is updated by hand (the app does not
 * count sign-ups); remove the offer once it reaches 0. Typed as numbers so the
 * landing can compare them after each hand edit.
 */
const founder: { spots: number; spotsLeft: number; frozenMonths: number } = {
  spots: 10,
  spotsLeft: 10,
  frozenMonths: 12,
};

export const SITE = {
  name: "Tengo Lugar",
  /** Who answers for the service and the data (Ley 25.326). */
  owner: "Santiago Avilez",
  contactEmail: "santiagoavilezdev@gmail.com",
  /** Contact WhatsApp for wa.me links: digits only, with the 9 of Argentine mobiles. */
  whatsapp: "5492984648765",
  /** Monthly price per professional in ARS of each paid plan (Free is $0); limits in `PLAN_LIMITS`. */
  prices: { basico: "10.000", pro: "20.000" },
  founder,
  /** Date of the current terms and privacy texts. */
  legalUpdatedAt: "11 de diciembre de 2026",
} as const;
