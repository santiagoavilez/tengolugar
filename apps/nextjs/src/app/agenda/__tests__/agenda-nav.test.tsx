import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AgendaNav } from "../_components/agenda-nav";

describe("agenda nav", () => {
  it("has just the day and Ajustes, and marks only the current one", () => {
    render(<AgendaNav current="ajustes" />);

    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Agenda" })).toHaveAttribute(
      "href",
      "/agenda",
    );
    expect(screen.getByRole("link", { name: "Ajustes" })).toHaveAttribute(
      "href",
      "/agenda/ajustes",
    );
    expect(screen.getByRole("link", { name: "Ajustes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Agenda" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
