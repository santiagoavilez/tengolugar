import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import OfflinePage from "~/app/offline/page";

describe("offline page", () => {
  it("tells the user there is no connection and offers a retry", () => {
    render(<OfflinePage />);

    expect(
      screen.getByRole("heading", { name: "Sin conexión" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  });
});
