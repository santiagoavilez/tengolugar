import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ClientsContainer } from "../_components/clients/clients-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  clients: vi.fn(),
  record: vi.fn(),
  save: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("../_components/attendance-summary", () => ({
  AttendanceSummary: () => null,
}));
vi.mock("../_components/reminder-summary", () => ({
  ReminderSummary: () => null,
}));
vi.mock("../_components/clients/waitlist-summary", () => ({
  WaitlistSummary: () => null,
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
      },
    },
    booking: {
      clients: {
        queryOptions: () => ({
          queryKey: ["booking", "clients"],
          queryFn: api.clients,
        }),
      },
    },
    clients: {
      record: {
        queryOptions: (input: { clientKey: string }) => ({
          queryKey: ["clients", "record", input],
          queryFn: () => api.record(input),
        }),
      },
      saveNote: {
        mutationOptions: (options: object) => ({
          mutationFn: api.save,
          ...options,
        }),
      },
      pathFilter: () => ({ queryKey: ["clients"] }),
    },
  }),
}));

const BA = "America/Argentina/Buenos_Aires";
const DAY_MS = 24 * 60 * 60 * 1000;
const visit = (
  id: string,
  status: string,
  startsAt = new Date("2026-11-13T01:30:00Z"),
) => ({ id, status, price: 5000, serviceName: "Corte", startsAt });
const record = {
  timezone: BA,
  client: { name: "José", phone: "5492984123456" },
  note: "Tijera",
  visits: [
    visit("1", "completed"),
    visit("2", "no_show"),
    visit("3", "cancelled"),
    // Relative to the real clock: one still ahead, one already past and unmarked.
    visit("4", "confirmed", new Date(Date.now() + 2 * DAY_MS)),
    visit("5", "confirmed", new Date(Date.now() - 2 * DAY_MS)),
  ],
};
const mount = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <ClientsContainer />
    </QueryClientProvider>,
  );

describe("client search and record", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.me.mockResolvedValue({ account: { timezone: BA } });
    api.clients.mockResolvedValue({
      timezone: BA,
      clients: [
        {
          key: "5492984123456",
          name: "José",
          phone: "5492984123456",
          bookings: 2,
          lastStartsAt: new Date("2026-11-13T01:30:00Z"),
        },
        {
          key: "name:ana",
          name: "Ana",
          phone: null,
          bookings: 1,
          lastStartsAt: new Date("2026-11-12T13:00:00Z"),
        },
      ],
    });
    api.record.mockResolvedValue(record);
    api.save.mockResolvedValue({ note: "Máquina" });
  });

  it("filters while typing, ignoring accents/case and phone punctuation, without another API request", async () => {
    mount();
    const search = await screen.findByRole("searchbox", {
      name: "Buscar por nombre o WhatsApp",
    });
    fireEvent.change(search, { target: { value: "JOSE" } });
    expect(
      screen.getByRole("button", { name: "Ver ficha de José" }),
    ).toBeVisible();
    expect(screen.queryByText("Ana")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "2984 12" } });
    expect(screen.getByText("José")).toBeVisible();
    fireEvent.change(search, { target: { value: "nobody" } });
    expect(
      screen.getByText("No encontramos clientes con esa búsqueda"),
    ).toBeVisible();
    fireEvent.change(search, { target: { value: "" } });
    expect(screen.getByText("Ana")).toBeVisible();
    expect(api.clients).toHaveBeenCalledTimes(1);
  });

  it("opens a record with the account-local visits, booked price, statuses and WhatsApp", async () => {
    mount();
    await screen.findByRole("button", { name: "Ver ficha de José" });
    expect(screen.getByRole("link", { name: "Clientes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver ficha de José" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "José" });
    expect(
      await within(sheet).findByRole("link", { name: /WhatsApp/ }),
    ).toHaveAttribute("href", "https://wa.me/5492984123456");
    for (const label of ["Vino", "No vino", "Cancelado", "Próximo"])
      expect(within(sheet).getByText(label)).toBeVisible();
    // A confirmed visit that already started is not "Próximo".
    expect(within(sheet).getByText("Sin marcar")).toBeVisible();
    expect(
      within(sheet).getAllByText(/jueves 12 de noviembre/)[0],
    ).toHaveTextContent("22:30");
    expect(within(sheet).getAllByText(/5\.000/)).toHaveLength(5);
  });

  it("saves only on explicit submit, refetches the stored note and permits clearing", async () => {
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver ficha de José" }),
    );
    const note = await screen.findByRole("textbox", {
      name: "Nota del cliente",
    });
    expect(note).toHaveValue("Tijera");
    expect(note).toHaveAttribute("maxLength", "1000");
    fireEvent.change(note, { target: { value: "Máquina" } });
    expect(api.save).not.toHaveBeenCalled();
    api.record.mockResolvedValue({ ...record, note: "Máquina" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nota" }));
    await waitFor(() =>
      expect(api.save.mock.calls[0]?.[0]).toEqual({
        clientKey: "5492984123456",
        note: "Máquina",
      }),
    );
    await waitFor(() => expect(api.record).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver ficha de José" }));
    expect(
      await screen.findByRole("textbox", { name: "Nota del cliente" }),
    ).toHaveValue("Máquina");
    fireEvent.change(
      screen.getByRole("textbox", { name: "Nota del cliente" }),
      { target: { value: "" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar nota" }));
    await waitFor(() =>
      expect(api.save.mock.calls[1]?.[0]).toEqual({
        clientKey: "5492984123456",
        note: "",
      }),
    );
  });

  it("never edits a cached note on reopen: waits for the fresh one", async () => {
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver ficha de José" }),
    );
    expect(
      await screen.findByRole("textbox", { name: "Nota del cliente" }),
    ).toHaveValue("Tijera");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));

    // The note changed elsewhere; its fetch is still in flight on reopen.
    let resolve: (value: typeof record) => void = () => undefined;
    api.record.mockReturnValue(
      new Promise<typeof record>((r) => {
        resolve = r;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Ver ficha de José" }));
    await waitFor(() => expect(api.record).toHaveBeenCalledTimes(2));
    expect(
      screen.queryByRole("textbox", { name: "Nota del cliente" }),
    ).not.toBeInTheDocument();

    resolve({ ...record, note: "Máquina" });
    expect(
      await screen.findByRole("textbox", { name: "Nota del cliente" }),
    ).toHaveValue("Máquina");
  });

  it("labels an unpaid deposit hold instead of calling it upcoming", async () => {
    api.record.mockResolvedValue({
      ...record,
      visits: [visit("6", "pending_deposit", new Date(Date.now() + DAY_MS))],
    });
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver ficha de José" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "José" });
    expect(await within(sheet).findByText("Seña pendiente")).toBeVisible();
    expect(within(sheet).queryByText("Próximo")).not.toBeInTheDocument();
  });

  it("does not offer WhatsApp for a masked demo phone and shows save errors without losing the draft", async () => {
    api.record.mockResolvedValue({
      ...record,
      client: { name: "José", phone: "549298412••••" },
    });
    api.save.mockRejectedValue(new Error("offline"));
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver ficha de José" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "José" });
    await within(sheet).findByRole("textbox", { name: "Nota del cliente" });
    expect(
      within(sheet).queryByRole("link", { name: /WhatsApp/ }),
    ).not.toBeInTheDocument();
    fireEvent.change(
      await screen.findByRole("textbox", { name: "Nota del cliente" }),
      { target: { value: "Draft" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar nota" }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(
      screen.getByRole("textbox", { name: "Nota del cliente" }),
    ).toHaveValue("Draft");
  });

  it("shows an empty record without a note editor for an unknown key", async () => {
    api.record.mockResolvedValue({
      timezone: BA,
      client: null,
      note: "",
      visits: [],
    });
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Ver ficha de José" }),
    );
    expect(
      await screen.findByText("No encontramos a este cliente"),
    ).toBeVisible();
    expect(
      screen.queryByRole("textbox", { name: "Nota del cliente" }),
    ).not.toBeInTheDocument();
  });
});
