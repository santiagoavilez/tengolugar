import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type * as Site from "~/lib/site";
import { Pricing } from "../pricing";

const founder = vi.hoisted(() => ({
  spots: 10,
  spotsLeft: 10,
  frozenMonths: 12,
}));
vi.mock("~/lib/site", async (importOriginal) => {
  const { SITE } = await importOriginal<typeof Site>();
  return { SITE: { ...SITE, founder } };
});

describe("pricing founder spots", () => {
  it("hides the count while no founder spot is taken", () => {
    founder.spotsLeft = 10;
    render(<Pricing features={[]} whatsappReminders />);

    expect(screen.getByRole("region", { name: "Precio" })).toHaveTextContent(
      "Fundador (primeros 10 profesionales)",
    );
    expect(screen.queryByText(/Quedan/)).toBeNull();
  });

  it("promises no WhatsApp messages while they are off", () => {
    render(<Pricing features={[]} whatsappReminders={false} />);

    const pricing = screen.getByRole("region", { name: "Precio" });
    expect(pricing).toHaveTextContent(
      "80 consultas al asistente por mes · 6 fotos",
    );
    expect(pricing).not.toHaveTextContent(/WhatsApp/);
  });

  it("shows the spots left once one is taken", () => {
    founder.spotsLeft = 7;
    render(<Pricing features={[]} whatsappReminders />);

    expect(screen.getByRole("region", { name: "Precio" })).toHaveTextContent(
      "Quedan 7 lugares.",
    );
  });
});
