import { describe, expect, it } from "vitest";

import type { Capability, OrgRole } from "../capabilities";
import { hasCapability, ORG_CAPABILITIES } from "../capabilities";

// Expected policy, written out explicitly so a change to the map must also
// change this table (the policy is the product's access-control contract).
const EXPECTED: Record<Capability, Record<OrgRole, boolean>> = {
  view_all_agendas: { "org:admin": true, "org:member": false },
  manage_staff: { "org:admin": true, "org:member": false },
  manage_services: { "org:admin": true, "org:member": false },
  resolve_deposits: { "org:admin": true, "org:member": false },
  manage_own_agenda: { "org:admin": true, "org:member": true },
  approve_own_deposits: { "org:admin": true, "org:member": true },
};

describe("hasCapability", () => {
  const cases = (Object.keys(EXPECTED) as Capability[]).flatMap((capability) =>
    (Object.keys(EXPECTED[capability]) as OrgRole[]).map(
      (role) => [capability, role, EXPECTED[capability][role]] as const,
    ),
  );

  it.each(cases)("%s as %s -> %s", (capability, role, expected) => {
    expect(hasCapability(role, capability)).toBe(expected);
  });

  it("covers every capability declared in the map", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(
      Object.keys(ORG_CAPABILITIES).sort(),
    );
  });

  it.each([null, undefined, "", "org:guest", "admin"])(
    "denies unknown or missing role %s on every capability",
    (role) => {
      for (const capability of Object.keys(ORG_CAPABILITIES) as Capability[]) {
        expect(hasCapability(role, capability)).toBe(false);
      }
    },
  );
});
