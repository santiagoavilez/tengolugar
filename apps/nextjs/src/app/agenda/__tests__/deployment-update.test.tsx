import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeploymentUpdateContainer } from "../_components/deployment-update-container";

vi.mock("~/env", () => ({
  env: { NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID: "dpl_current" },
}));

describe("deployment update notice", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the agenda open until the barber chooses to update", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ v: "dpl_new" }),
      }),
    );
    render(<DeploymentUpdateContainer />);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Hay una nueva versión",
    );
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(reload).toHaveBeenCalledOnce();
  });
});
