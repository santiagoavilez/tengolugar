import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import StartPage from "../page";

vi.mock("~/app/agenda/_components/public-config", () => ({
  linkHost: "tengolugar.com",
}));
vi.mock("../_components/draft-container", () => ({
  DraftContainer: () => null,
}));

describe("StartPage", () => {
  it("links back to the landing", () => {
    render(<StartPage />);

    expect(
      screen.getByRole("link", { name: /volver al inicio/i }),
    ).toHaveAttribute("href", "/");
  });
});
