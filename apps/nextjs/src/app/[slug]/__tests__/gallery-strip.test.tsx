import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GalleryStrip } from "../_components/gallery-strip";

describe("GalleryStrip", () => {
  it("shows every photo under Trabajos, lazy loaded", () => {
    render(
      <GalleryStrip
        name="Manuel Pérez"
        photos={["g/a", "g/b", "g/c"]}
        cloudName="demo"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Trabajos" }),
    ).toBeInTheDocument();
    const images = screen.getAllByRole("img");
    expect(images).toHaveLength(3);
    expect(images[0]).toHaveAttribute("alt", "Trabajo de Manuel Pérez 1");
    expect(images[0]).toHaveAttribute("loading", "lazy");
    expect(images[2]?.getAttribute("src")).toContain("g/c");
  });

  it("renders nothing without photos", () => {
    const { container } = render(
      <GalleryStrip name="Manuel Pérez" photos={[]} cloudName="demo" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
