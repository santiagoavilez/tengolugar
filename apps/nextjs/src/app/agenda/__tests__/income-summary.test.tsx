import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatPrice } from "~/lib/service-format";
import { IncomeSummary } from "../_components/income-summary";

describe("income summary", () => {
  it("labels clients, expected and collected income", () => {
    render(
      <IncomeSummary
        label="Resumen del día"
        summary={{ clients: 1, expected: 8000, collected: 0 }}
      />,
    );

    expect(
      screen.getByRole("region", { name: "Resumen del día" }),
    ).toBeTruthy();
    expect(screen.getByText("Clientes").nextSibling?.textContent).toBe("1");
    expect(screen.getByText("Esperado").nextSibling?.textContent).toBe(
      formatPrice(8000),
    );
    expect(screen.getByText("Cobrado").nextSibling?.textContent).toBe(
      formatPrice(0),
    );
  });

  it("shows a visible title when given one", () => {
    render(
      <IncomeSummary
        label="Resumen del mes"
        title="Noviembre"
        summary={{ clients: 0, expected: 0, collected: 0 }}
      />,
    );

    expect(
      screen.getByRole("region", { name: "Resumen del mes" }).textContent,
    ).toMatch(/^Noviembre/);
  });
});
