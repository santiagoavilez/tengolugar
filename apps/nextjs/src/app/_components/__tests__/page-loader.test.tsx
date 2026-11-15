import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PageLoader } from "../page-loader";

describe("PageLoader", () => {
  it("announces the loading state and shows the logo symbol, not a gray block", () => {
    const { container } = render(<PageLoader />);

    expect(screen.getByRole("status", { name: "Cargando" })).toBeVisible();
    const symbol = container.querySelector("img");
    expect(symbol).toHaveAttribute("src", "/brand/tengolugar-simbolo.svg");
    expect(symbol).toHaveClass("animate-pulse");
  });
});
