import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PublicLinkActions } from "../_components/public-link-actions";

describe("public link actions", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens the public page in a new tab", () => {
    render(<PublicLinkActions slug="juan-perez" />);
    const link = screen.getByRole("link", { name: "Ver mi página" });
    expect(link).toHaveAttribute("href", "/juan-perez");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("copies the full link of this site and confirms", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<PublicLinkActions slug="juan-perez" />);

    fireEvent.click(screen.getByRole("button", { name: "Copiar link" }));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/juan-perez`,
      ),
    );
    expect(
      await screen.findByRole("button", { name: "¡Link copiado!" }),
    ).toBeInTheDocument();
  });

  it("says so when the browser refuses to copy", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    render(<PublicLinkActions slug="juan-perez" />);

    fireEvent.click(screen.getByRole("button", { name: "Copiar link" }));

    expect(
      await screen.findByText("No pudimos copiarlo. Seleccionalo a mano."),
    ).toBeInTheDocument();
  });
});
