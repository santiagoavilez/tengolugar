import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AgendaNav } from "../_components/agenda-nav";

describe("agenda nav", () => {
  it("has the day, Clientes and Ajustes, and marks only the current one", () => {
    render(<AgendaNav current="clientes" />);

    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Agenda" })).toHaveAttribute(
      "href",
      "/agenda",
    );
    expect(screen.getByRole("link", { name: "Clientes" })).toHaveAttribute(
      "href",
      "/agenda/clientes",
    );
    expect(screen.getByRole("link", { name: "Ajustes" })).toHaveAttribute(
      "href",
      "/agenda/ajustes",
    );
    expect(screen.getByRole("link", { name: "Clientes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Agenda" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByRole("link", { name: "Ajustes" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
