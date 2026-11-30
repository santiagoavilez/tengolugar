import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PendingDepositCard } from "../_components/day/pending-deposit-card";

const revision = "a".repeat(32);
const deposit = {
  bookingId: "booking-id",
  clientName: "Ana",
  clientPhone: "5491112345678",
  service: "Corte",
  startsAt: new Date("2026-11-29T13:00:00Z"),
  uploadedAt: new Date("2026-11-28T13:00:00Z"),
  amount: 2000,
  receiptRevision: revision,
  proofIsPdf: false,
};
const timeZone = "America/Argentina/Buenos_Aires";

function setup(
  now = new Date(deposit.startsAt.getTime() - 1),
  proofIsPdf = false,
  lateReason: "taken" | "phone_limit" | null = null,
) {
  const onApprove = vi.fn();
  const onReject = vi.fn();
  const onPayAtVenue = vi.fn();
  const onNoShow = vi.fn();
  render(
    <PendingDepositCard
      deposit={{ ...deposit, proofIsPdf, lateReason }}
      timeZone={timeZone}
      now={now}
      onApprove={onApprove}
      onReject={onReject}
      onPayAtVenue={onPayAtVenue}
      onNoShow={onNoShow}
      onResolveLate={vi.fn()}
      busy={false}
    />,
  );
  return { onApprove, onReject, onPayAtVenue, onNoShow };
}

it("explains the phone limit and keeps staff follow-up actions", () => {
  setup(deposit.startsAt, false, "phone_limit");

  expect(
    screen.getByText("Seña tardía: límite de turnos alcanzado"),
  ).toBeVisible();
  expect(screen.queryByText(/lugar tomado/i)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Seña recibida" }),
  ).not.toBeInTheDocument();
  const chat = screen.getByRole("link", { name: "Avisarle por WhatsApp" });
  const message = new URL(chat.getAttribute("href") ?? "").searchParams.get(
    "text",
  );
  expect(message).toContain("alcanzaste el límite de turnos reservados");
  expect(message).not.toContain("tomado");
});

it("links to the protected PDF instead of rendering its bytes as an image", () => {
  setup(deposit.startsAt, true);
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Descargar comprobante PDF" }),
  ).toHaveAttribute(
    "href",
    `/api/deposit-proof/booking-id?revision=${revision}`,
  );
});

it("shows the receipt and its date, amount and service, and opens the private proxy to enlarge", () => {
  const { onApprove } = setup();

  expect(screen.getByText("Nueva seña")).toBeVisible();
  expect(screen.getByText("Ana")).toBeVisible();
  expect(screen.getByText(/Corte/)).toBeVisible();
  expect(screen.getByText(/10:00/)).toBeVisible();
  expect(screen.getByText(/2\.000/)).toBeVisible();
  const image = screen.getByRole("img", { name: "Comprobante de seña" });
  expect(image).toHaveAttribute(
    "src",
    `/api/deposit-proof/booking-id?revision=${revision}`,
  );
  expect(
    screen.getByRole("link", { name: "Ver comprobante ampliado" }),
  ).toHaveAttribute(
    "href",
    `/api/deposit-proof/booking-id?revision=${revision}`,
  );
  fireEvent.click(screen.getByRole("button", { name: "Seña recibida" }));
  expect(
    screen.queryByRole("button", { name: "No vino" }),
  ).not.toBeInTheDocument();
  expect(onApprove).toHaveBeenCalledOnce();
});

it("asks for an explicit rejection reason before submitting it", () => {
  const { onReject } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Rechazar comprobante" }));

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

it("keeps all choices and adds the unresolved badge and no-show action at the appointment start", () => {
  const { onPayAtVenue, onNoShow } = setup(deposit.startsAt);
  expect(screen.getByText("Seña sin confirmar")).toBeVisible();
  expect(screen.getByRole("button", { name: "Seña recibida" })).toBeEnabled();
  expect(
    screen.getByRole("button", { name: "Rechazar comprobante" }),
  ).toBeEnabled();
  fireEvent.click(
    screen.getByRole("button", { name: "Cobrar todo en el local" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "No vino" }));
  expect(onPayAtVenue).toHaveBeenCalledOnce();
  expect(onNoShow).toHaveBeenCalledOnce();
});
