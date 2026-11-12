/**
 * Public identity of the product, shown on the landing and the legal pages.
 * The name is a placeholder until the branding decision (ADR 0006, item 3).
 */
export const SITE = {
  name: "Turnos",
  /** Who answers for the service and the data (Ley 25.326). */
  owner: "Santiago Avilez",
  contactEmail: "santiagoavilezdev@gmail.com",
  /** Contact WhatsApp for wa.me links: digits only, with the 9 of Argentine mobiles. */
  whatsapp: "5492984648765",
  /** The one plan's monthly price per barber in ARS, as shown on the landing. */
  monthlyPrice: "20.000",
  /** Launch offer: a percentage off the list price, kept while subscribed. Remove it once the spots are taken. */
  founder: { discountPercent: 50, spots: 10 },
  /** Date of the current terms and privacy texts. */
  legalUpdatedAt: "10 de noviembre de 2026",
} as const;
