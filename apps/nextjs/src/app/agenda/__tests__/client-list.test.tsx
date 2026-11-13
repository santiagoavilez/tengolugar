import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ClientList } from "../_components/clients/client-list";

const BA = "America/Argentina/Buenos_Aires";

describe("client list", () => {
  it("shows each client's name, number as a WhatsApp link, count and last visit", () => {
    render(
      <ClientList
        search=""
        onSearch={vi.fn()}
        onSelect={vi.fn()}
        timeZone={BA}
        clients={[
          {
            name: "Ana",
            key: "5492995550000",
            phone: "+54 9 299 555-0000",
            bookings: 3,
            // 01:00 UTC on the 10th is still the 9th in Buenos Aires.
            lastStartsAt: new Date("2026-11-10T01:00:00Z"),
          },
          {
            name: "Beto",
            key: "name:beto",
            phone: null,
            bookings: 1,
            lastStartsAt: new Date("2026-11-02T13:00:00Z"),
          },
        ]}
      />,
    );

    const rows = within(
      screen.getByRole("region", { name: "Tus clientes" }),
    ).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Ana");
    expect(rows[0]).toHaveTextContent(
      "3 turnos · último: lunes 9 de noviembre",
    );
    // Only Ana has a number: one link in the list, hers.
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "WhatsApp de Ana: +54 9 299 555-0000" }),
    ).toHaveAttribute("href", "https://wa.me/5492995550000");
    expect(rows[1]).toHaveTextContent("1 turno · último:");
    expect(rows[1]).toHaveTextContent("Sin número");
  });

  it("says so when nobody booked yet", () => {
    render(
      <ClientList
        timeZone={BA}
        clients={[]}
        search=""
        onSearch={vi.fn()}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByText(/Todavía no tenés clientes/)).toBeVisible();
  });
});
