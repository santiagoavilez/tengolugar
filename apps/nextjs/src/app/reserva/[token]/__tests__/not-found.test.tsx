import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ReservationNotFound from "../not-found";

describe("ReservationNotFound", () => {
  it("tells the client the booking was not found, in Spanish, with a way out", () => {
    render(<ReservationNotFound />);

    expect(
      screen.getByRole("heading", { name: "No encontramos este turno" }),
    ).toBeVisible();
    expect(screen.getByText("Revisá que el link esté completo.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Ir al inicio" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
