import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import ErrorPage from "../error";
import GlobalError from "../global-error";

describe("error pages", () => {
  it.each([
    ["error.tsx", ErrorPage],
    ["global-error.tsx", GlobalError],
  ])("%s says what happened in Spanish and retries", (_, Page) => {
    const reset = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(<Page error={new Error("secret detail")} reset={reset} />);

    expect(
      screen.getByRole("heading", { name: "Algo salió mal" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret detail/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reset).toHaveBeenCalledOnce();
  });
});
