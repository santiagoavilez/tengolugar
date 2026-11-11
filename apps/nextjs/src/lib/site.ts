/**
 * Public identity of the product, shown on the landing and the legal pages.
 * The name is a placeholder until the branding decision (ADR 0006, item 3).
 */
export const SITE = {
  name: "Turnos",
  /** Who answers for the service and the data (Ley 25.326). */
  owner: "Santiago Avilez",
  contactEmail: "santiagoavilezdev@gmail.com",
  /** Date of the current terms and privacy texts. */
  legalUpdatedAt: "10 de noviembre de 2026",
} as const;
