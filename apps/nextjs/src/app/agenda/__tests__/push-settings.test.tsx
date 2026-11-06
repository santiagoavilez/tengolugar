import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PushStatus } from "~/lib/use-push-notifications";
import { PushSettings } from "../_components/push-settings";

const renderCard = (status: PushStatus, over = {}) => {
  const props = {
    status,
    isWorking: false,
    onEnable: vi.fn(),
    onDisable: vi.fn(),
    ...over,
  };
  render(<PushSettings {...props} />);
  return props;
};

describe("push settings card", () => {
  it("offers to turn notices on, explaining what they are", () => {
    const props = renderCard("off");

    expect(
      screen.getByText(/cuando un cliente reserva o cancela/i),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Activar avisos" }));
    expect(props.onEnable).toHaveBeenCalled();
  });

  it("says they are on and lets the barber turn them off", () => {
    const props = renderCard("on");

    expect(screen.getByText(/activados en este dispositivo/i)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    expect(props.onDisable).toHaveBeenCalled();
  });

  it("explains every state where it cannot be turned on, without a button", () => {
    const cases: [PushStatus, RegExp][] = [
      ["needs-install", /agregá la app a tu pantalla de inicio/i],
      ["unsupported", /este navegador no puede recibir avisos/i],
      ["denied", /bloqueaste los avisos/i],
      ["unavailable", /todavía no están disponibles/i],
    ];
    for (const [status, text] of cases) {
      const { unmount } = render(
        <PushSettings
          status={status}
          isWorking={false}
          onEnable={vi.fn()}
          onDisable={vi.fn()}
        />,
      );
      expect(screen.getByText(text)).toBeVisible();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("disables the button while working and shows an error", () => {
    renderCard("off", { isWorking: true, error: "Probá de nuevo." });

    expect(screen.getByRole("button", { name: "Activando..." })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Probá de nuevo.");
  });

  it("lets the barber retry when checking failed", () => {
    const onRetry = vi.fn();
    renderCard("error", { onRetry });

    expect(screen.getByText(/no pudimos revisar los avisos/i)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("shows nothing actionable while it is still checking", () => {
    renderCard("loading");

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
