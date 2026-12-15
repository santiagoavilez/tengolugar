import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AccessBanner } from "../_components/access/access-banner";

// `now` is injected: these fixed dates never meet the real clock.
const NOW = new Date("2026-03-10T15:00:00Z"); // 12:00 in Buenos Aires
const DAY = 86_400_000;
const until = (days: number) => new Date(NOW.getTime() + days * DAY);

const renderBanner = (
  accessUntil: Date,
  accessStatus: "trial" | "active" | "suspended" = "trial",
) =>
  render(
    <AccessBanner
      accessStatus={accessStatus}
      accessUntil={accessUntil}
      now={NOW}
      whatsapp="5492984000000"
    />,
  );

describe("AccessBanner", () => {
  it("shows nothing with more than 5 days left", () => {
    const { container } = renderBanner(until(6));
    expect(container).toBeEmptyDOMElement();
  });

  it("warns when the trial ends within 5 days, with the date in Buenos Aires", () => {
    // 02:00Z on the 15th is still the 14th in Buenos Aires.
    renderBanner(new Date("2026-03-15T02:00:00Z"));

    expect(
      screen.getByText(
        "Tu prueba vence el 14 de marzo. Después seguís en el plan Free; escribime por WhatsApp para pasar a Básico o Pro.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /whatsapp/i })).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/wa\.me\/5492984000000\?text=/),
    );
  });

  it("says the access, not the trial, for a paying account", () => {
    renderBanner(until(2), "active");
    expect(screen.getByText(/^Tu acceso vence el/)).toBeInTheDocument();
  });

  it("says it already ended during the grace days", () => {
    renderBanner(until(-2), "active");
    expect(screen.getByText(/^Tu acceso venció el/)).toBeInTheDocument();
  });

  it("says an ended trial is on Free, with no read-only notice", () => {
    renderBanner(until(-1));
    expect(
      screen.getByText(
        "Tu prueba terminó: estás en el plan Free. Escribime por WhatsApp para pasar a Básico o Pro.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/solo lectura/)).not.toBeInTheDocument();
  });

  it("says lapsed paid access is on Free after the grace days", () => {
    renderBanner(until(-11), "active");
    expect(
      screen.getByText(/^Tu acceso terminó: estás en el plan Free\./),
    ).toBeInTheDocument();
  });

  it("says the account is read-only once suspended", () => {
    renderBanner(until(20), "suspended");

    expect(
      screen.getByText("Tu cuenta está en solo lectura."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /whatsapp/i })).toBeInTheDocument();
  });
});
