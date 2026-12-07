import { describe, expect, it } from "vitest";

import type { ServiceWithUses } from "../agenda-copilot-proposal";
import { buildProposal } from "../agenda-copilot-proposal";

const args = { clientName: "Juan", date: "2026-11-02", time: "20:00" };
const timezone = "America/Argentina/Buenos_Aires";
const now = new Date("2026-11-02T23:29:59Z");
const cut = {
  id: "cut",
  name: "Córte",
  durationMin: 30,
  price: 8000,
  uses: 2,
};
const combo = {
  id: "combo",
  name: "Corte y barba",
  durationMin: 60,
  price: 12000,
  uses: 5,
};
const question = {
  kind: "clarify",
  question: "¿Cuál servicio? Tenés: Córte, Corte y barba",
};

describe("appointment proposal", () => {
  const propose = (services: ServiceWithUses[], serviceName?: string | null) =>
    buildProposal({ args: { ...args, serviceName }, services, timezone, now });

  it.each([
    ["  CORTE  ", cut.id],
    ["BARBÁ", combo.id],
    ["Quiero CÓRTE", cut.id],
  ])("resolves %s before falling back to usage", (serviceName, serviceId) => {
    expect(propose([cut, combo], serviceName)).toMatchObject({
      kind: "proposal",
      proposal: { serviceId, serviceDefaulted: false },
    });
  });

  it.each(["cor", "coloración", " "])(
    "asks which service when %j has no unique match",
    (serviceName) => {
      expect(propose([cut, combo], serviceName)).toEqual(question);
    },
  );

  it("defaults to the unique most-used service when none is named", () => {
    expect(propose([cut, combo], null)).toMatchObject({
      kind: "proposal",
      proposal: { serviceId: combo.id, serviceDefaulted: true },
    });
  });

  it.each([0, 2])("asks which service when usage is tied at %i", (uses) => {
    expect(
      propose([
        { ...cut, uses },
        { ...combo, uses },
      ]),
    ).toEqual(question);
  });

  it("defaults to the only active service even with no appointment history", () => {
    expect(propose([{ ...cut, uses: 0 }])).toMatchObject({
      kind: "proposal",
      proposal: { serviceId: cut.id, serviceDefaulted: true },
    });
  });

  it("asks the professional to create a service when none are active", () => {
    expect(propose([])).toEqual({
      kind: "clarify",
      question: "Primero creá un servicio para poder agendar.",
    });
  });

  it.each([
    [now, false],
    [new Date("2026-11-02T23:30:00Z"), true],
  ] as const)(
    "uses local wall-clock time and checks end time against %s",
    (clock, historical) => {
      expect(
        buildProposal({ args, services: [cut], timezone, now: clock }),
      ).toEqual({
        kind: "proposal",
        proposal: {
          clientName: "Juan",
          startsAt: new Date("2026-11-02T23:00:00Z"),
          endsAt: new Date("2026-11-02T23:30:00Z"),
          timezone,
          serviceId: cut.id,
          serviceName: cut.name,
          durationMin: cut.durationMin,
          price: cut.price,
          serviceDefaulted: true,
          historical,
        },
      });
    },
  );
});
