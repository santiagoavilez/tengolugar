import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  lateReason: "taken" | "phone_limit" | "started" | null = null,
) {
  const onApprove = vi.fn();
  const onReject = vi.fn();
  const onPayAtVenue = vi.fn();
  const onNoShow = vi.fn();
  const card = (receiptRevision = revision) => (
    <PendingDepositCard
      deposit={{ ...deposit, receiptRevision, proofIsPdf, lateReason }}
      timeZone={timeZone}
      now={now}
      onApprove={onApprove}
      onReject={onReject}
      onPayAtVenue={onPayAtVenue}
      onNoShow={onNoShow}
      onResolveLate={vi.fn()}
      busy={false}
    />
  );
  const { rerender } = render(card());
  return {
    onApprove,
    onReject,
    onPayAtVenue,
    onNoShow,
    replaceReceipt: (next: string) => rerender(card(next)),
  };
}

// The professional has the receipt in front of them once its image loads
// (next/image reports the load after decoding, so it lands a tick later).
const showReceipt = async () => {
  fireEvent.load(screen.getByRole("img", { name: "Comprobante de seña" }));
  await waitFor(() =>
    expect(
      screen.queryByText("Mirá el comprobante para confirmarlo o rechazarlo."),
    ).not.toBeInTheDocument(),
  );
};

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

it("explains a receipt that arrived once the appointment had started", () => {
  setup(deposit.startsAt, false, "started");

  expect(screen.getByText("Seña tardía: el turno ya empezó")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Seña recibida" }),
  ).not.toBeInTheDocument();
  const chat = screen.getByRole("link", { name: "Avisarle por WhatsApp" });
  const message = new URL(chat.getAttribute("href") ?? "").searchParams.get(
    "text",
  );
  expect(message).toContain("cuando el turno ya había empezado");
  // A late receipt is followed up by hand, never marked as a no-show here.
  expect(screen.queryByText("Seña sin confirmar")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "No vino" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Marcar como resuelto" }),
  ).toBeEnabled();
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

it("shows the receipt and its date, amount and service, and opens the private proxy to enlarge", async () => {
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
  await showReceipt();
  fireEvent.click(screen.getByRole("button", { name: "Seña recibida" }));
  expect(
    screen.queryByRole("button", { name: "No vino" }),
  ).not.toBeInTheDocument();
  expect(onApprove).toHaveBeenCalledOnce();
});

it("asks for an explicit rejection reason before submitting it", async () => {
  const { onReject } = setup();
  await showReceipt();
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

it("keeps all choices and adds the unresolved badge and no-show action at the appointment start", async () => {
  const { onPayAtVenue, onNoShow } = setup(deposit.startsAt);
  expect(screen.getByText("Seña sin confirmar")).toBeVisible();
  await showReceipt();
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

it("keeps the receipt decisions locked until the receipt image is on screen", async () => {
  const { onPayAtVenue } = setup();
  const approve = screen.getByRole("button", { name: "Seña recibida" });
  const reject = screen.getByRole("button", { name: "Rechazar comprobante" });
  expect(approve).toBeDisabled();
  expect(reject).toBeDisabled();
  expect(
    screen.getByText("Mirá el comprobante para confirmarlo o rechazarlo."),
  ).toBeVisible();
  // Collecting everything at the venue does not depend on the receipt.
  fireEvent.click(
    screen.getByRole("button", { name: "Cobrar todo en el local" }),
  );
  expect(onPayAtVenue).toHaveBeenCalledOnce();

  await showReceipt();

  expect(approve).toBeEnabled();
  expect(reject).toBeEnabled();
  expect(
    screen.queryByText("Mirá el comprobante para confirmarlo o rechazarlo."),
  ).not.toBeInTheDocument();
});

it("unlocks a PDF receipt only after the professional downloads it", () => {
  setup(undefined, true);
  expect(screen.getByRole("button", { name: "Seña recibida" })).toBeDisabled();

  fireEvent.click(
    screen.getByRole("link", { name: "Descargar comprobante PDF" }),
  );

  expect(screen.getByRole("button", { name: "Seña recibida" })).toBeEnabled();
});

it("unlocks a PDF receipt opened with the middle button too", () => {
  setup(undefined, true);

  fireEvent(
    screen.getByRole("link", { name: "Descargar comprobante PDF" }),
    new MouseEvent("auxclick", { bubbles: true, button: 1 }),
  );

  expect(screen.getByRole("button", { name: "Seña recibida" })).toBeEnabled();
});

it("locks the decisions again when the client replaces the receipt", async () => {
  const { replaceReceipt } = setup();
  await showReceipt();
  expect(screen.getByRole("button", { name: "Seña recibida" })).toBeEnabled();

  replaceReceipt("b".repeat(32));

  expect(screen.getByRole("button", { name: "Seña recibida" })).toBeDisabled();
  expect(
    screen.getByRole("img", { name: "Comprobante de seña" }),
  ).toHaveAttribute(
    "src",
    `/api/deposit-proof/booking-id?revision=${"b".repeat(32)}`,
  );
});
