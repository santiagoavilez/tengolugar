import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PendingDepositCard } from "../_components/day/pending-deposit-card";

const deposit = {
  bookingId: "booking-id",
  clientName: "Ana",
  clientPhone: "5491112345678",
  service: "Corte",
  startsAt: new Date("2026-11-29T13:00:00Z"),
  uploadedAt: new Date("2026-11-28T13:00:00Z"),
  amount: 2000,
  lateTaken: false,
};
const timeZone = "America/Argentina/Buenos_Aires";

function setup() {
  const onApprove = vi.fn();
  const onReject = vi.fn();
  render(
    <PendingDepositCard
      deposit={deposit}
      timeZone={timeZone}
      onApprove={onApprove}
      onReject={onReject}
      onResolveLate={vi.fn()}
      busy={false}
    />,
  );
  return { onApprove, onReject };
}

it("shows the receipt and its date, amount and service, and opens the private proxy to enlarge", () => {
  const { onApprove } = setup();

  expect(screen.getByText("Nueva seña")).toBeVisible();
  expect(screen.getByText("Ana")).toBeVisible();
  expect(screen.getByText(/Corte/)).toBeVisible();
  expect(screen.getByText(/10:00/)).toBeVisible();
  expect(screen.getByText(/2\.000/)).toBeVisible();
  const image = screen.getByRole("img", { name: "Comprobante de seña" });
  expect(image).toHaveAttribute("src", "/api/deposit-proof/booking-id");
  expect(
    screen.getByRole("link", { name: "Ver comprobante ampliado" }),
  ).toHaveAttribute("href", "/api/deposit-proof/booking-id");
  fireEvent.click(screen.getByRole("button", { name: "Aprobar" }));
  expect(onApprove).toHaveBeenCalledOnce();
});

it("asks for an explicit rejection reason before submitting it", () => {
  const { onReject } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Rechazar" }));

  const reason = screen.getByRole("combobox", { name: "Motivo del rechazo" });
  for (const label of [
    "No llegó la transferencia",
    "El monto no coincide",
    "No se lee el comprobante",
    "Otro motivo",
  ]) {
    expect(screen.getByRole("option", { name: label })).toBeInTheDocument();
  }
  const submit = screen.getByRole("button", { name: "Confirmar rechazo" });
  expect(submit).toBeDisabled();
  fireEvent.change(reason, { target: { value: "unreadable" } });
  fireEvent.click(submit);
  expect(onReject).toHaveBeenCalledWith("unreadable");
});
