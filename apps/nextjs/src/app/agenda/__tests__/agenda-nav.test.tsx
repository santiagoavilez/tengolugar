import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AgendaNav } from "../_components/agenda-nav";

describe("agenda nav", () => {
  it("links to every section and marks only the current one", () => {
    render(<AgendaNav current="servicios" />);

    expect(screen.getByRole("link", { name: "Agenda" })).toHaveAttribute(
      "href",
      "/agenda",
    );
    expect(screen.getByRole("link", { name: "Servicios" })).toHaveAttribute(
      "href",
      "/agenda/servicios",
    );
    expect(screen.getByRole("link", { name: "Horarios" })).toHaveAttribute(
      "href",
      "/agenda/horarios",
    );
    expect(screen.getByRole("link", { name: "Perfil" })).toHaveAttribute(
      "href",
      "/agenda/perfil",
    );
    expect(screen.getByRole("link", { name: "Servicios" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Agenda" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
