import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { WaitlistNotices } from "../_components/clients/waitlist-notices";

const BA = "America/Argentina/Buenos_Aires";
const item = {
  entryId: "e1",
  clientName: "Ana",
  clientPhone: "5492984123456",
  // Tuesday 10 November, 10:00 in Buenos Aires.
  startsAt: new Date("2026-11-10T13:00:00Z"),
  bookingUrl: "/manuel?fecha=2026-11-10&hora=10:00",
};

describe("waitlist notices", () => {
  it("opens WhatsApp with the freed slot and the booking link, and records it", () => {
    const onNotify = vi.fn();
    render(
      <WaitlistNotices
        items={[item]}
        timeZone={BA}
        professionalName="Manuel"
        origin="https://turnobarberia.com"
        onNotify={onNotify}
      />,
    );

    const link = screen.getByRole("link", {
      name: "Avisar por WhatsApp a Ana del turno del martes 10 de noviembre, 10:00",
    });
    expect(decodeURIComponent(link.getAttribute("href") ?? "")).toBe(
      "https://wa.me/5492984123456?text=Hola Ana, se liberó un turno el martes 10 de noviembre a las 10:00 con Manuel. Si te sirve, reservalo acá: https://turnobarberia.com/manuel?fecha=2026-11-10&hora=10:00",
    );
    fireEvent.click(link);
    expect(onNotify).toHaveBeenCalledWith(item);
  });

  it("renders nothing when nobody is waiting for a freed slot", () => {
    const { container } = render(
      <WaitlistNotices
        items={[]}
        timeZone={BA}
        professionalName="Manuel"
        origin="https://turnobarberia.com"
        onNotify={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
