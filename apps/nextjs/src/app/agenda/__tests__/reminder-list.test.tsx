import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ReminderItem } from "../_components/reminder-list";
import { ReminderList } from "../_components/reminder-list";

const BA = "America/Argentina/Buenos_Aires";
// Sunday 2026-11-08 09:00 local; the reminders are for Monday the 9th.
const NOW = new Date("2026-11-08T12:00:00Z");

const item = (over: Partial<ReminderItem> = {}): ReminderItem => ({
  id: "b1",
  startsAt: new Date("2026-11-09T13:00:00Z"),
  clientName: "Ana",
  clientPhone: "+54 9 299 555-0000",
  serviceName: "Corte",
  professionalName: "Santi",
  ...over,
});

const renderList = (reminders: ReminderItem[]) => {
  const onRemind = vi.fn();
  render(
    <ReminderList
      reminders={reminders}
      timeZone={BA}
      now={NOW}
      onRemind={onRemind}
    />,
  );
  return onRemind;
};

describe("reminder list", () => {
  it("lists client, service, day and time, with the plan's WhatsApp message", () => {
    renderList([item()]);

    const list = screen.getByRole("region", {
      name: "Recordatorios para mandar hoy",
    });
    expect(within(list).getByText("Ana")).toBeVisible();
    expect(
      within(list).getByText("Corte · lunes 9 de noviembre, 10:00"),
    ).toBeVisible();
    const link = within(list).getByRole("link", {
      name: "Recordar por WhatsApp a Ana",
    });
    expect(link).toHaveTextContent("Recordar por WhatsApp");
    expect(link).toHaveAttribute(
      "href",
      `https://wa.me/5492995550000?text=${encodeURIComponent(
        "Hola Ana, te recuerdo tu turno de Corte mañana lunes 9 de noviembre a las 10:00 con Santi. ¿Confirmás? Respondé SÍ o NO PUEDO.",
      )}`,
    );
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("records the reminder of the tapped client only", () => {
    const onRemind = renderList([
      item(),
      item({ id: "b2", clientName: "Beto" }),
    ]);

    fireEvent.click(
      screen.getByRole("link", { name: "Recordar por WhatsApp a Beto" }),
    );

    expect(onRemind).toHaveBeenCalledTimes(1);
    expect(onRemind).toHaveBeenCalledWith("b2");
  });

  it("shows nothing when nobody is left to remind", () => {
    const { container } = render(
      <ReminderList
        reminders={[]}
        timeZone={BA}
        now={NOW}
        onRemind={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("offers no button for a phone without digits", () => {
    renderList([item({ clientPhone: "sin número" })]);

    expect(screen.getByText("Ana")).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
