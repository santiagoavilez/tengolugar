/**
 * Capability -> minimum organization role. SINGLE SOURCE OF TRUTH for
 * role-based access (owner vs barber).
 *
 * Used by SHOP accounts only (an owner's Clerk organization with barbers, see
 * ADR 0003). An individual barber owns their account and needs no roles. No
 * procedure uses it yet: shop onboarding comes in a later phase.
 *
 * - Roles come from Clerk: `org:admin` = owner, `org:member` = barber.
 *   No custom Clerk roles or permissions are used.
 * - Policy lives here, in code: not in the Clerk dashboard and not scattered
 *   per procedure. Changing the policy = changing a value in this map.
 * - This module is pure (no imports). The backend consumes it through the
 *   `orgProcedure` middleware (`src/trpc.ts`); the frontend may import it from
 *   `@acme/api/capabilities` for UX only (hiding forbidden actions).
 */

export type OrgRole = "org:admin" | "org:member";

export const ORG_CAPABILITIES = {
  // Owner only
  view_all_agendas: "org:admin",
  manage_staff: "org:admin",
  manage_services: "org:admin",
  resolve_deposits: "org:admin",

  // Owner and barber
  manage_own_agenda: "org:member",
  approve_own_deposits: "org:member",
} as const satisfies Record<string, OrgRole>;

export type Capability = keyof typeof ORG_CAPABILITIES;

/**
 * Whether a role can run a capability. The owner can run everything; a barber
 * only what the map marks as `org:member`. Unknown or missing roles are denied.
 */
export const hasCapability = (
  role: string | null | undefined,
  capability: Capability,
): boolean => {
  if (role === "org:admin") return true;
  return role === "org:member" && ORG_CAPABILITIES[capability] === "org:member";
};
