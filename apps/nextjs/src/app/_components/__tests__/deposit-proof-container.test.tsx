import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatPrice } from "~/lib/service-format";
import { DepositProofContainer } from "../deposit-proof-container";

const receipt = new File(["receipt"], "receipt.png", { type: "image/png" });
const pdf = new File(["%PDF-"], "receipt.pdf", { type: "application/pdf" });
const previewUrl = "blob:deposit-proof";
const fetchProof = vi.fn<typeof fetch>();
const writeText = vi.fn<(value: string) => Promise<void>>();
const refresh = vi.fn();
const createPreview = vi.fn(() => previewUrl);
const disposePreview = vi.fn();

const deposit = (alias: string | null = "manuel.turnos") => ({
  amount: 5000,
  alias,
  holdExpiresAt: new Date(Date.now() + 120_000),
  proofUploaded: false,
  serverNow: new Date(),
});

const show = (terms = deposit()) =>
  render(
    <DepositProofContainer
      token="private-booking-token"
      deposit={terms}
      onChanged={refresh}
    />,
  );

const chooseReceipt = (file = receipt) =>
  fireEvent.change(screen.getByLabelText("Comprobante de la transferencia"), {
    target: { files: [file] },
  });

describe("deposit proof container", () => {
  // jsdom doesn't provide these object URL functions.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- restore static URL functions
  const { createObjectURL, revokeObjectURL } = URL;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchProof);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    URL.createObjectURL = createPreview;
    URL.revokeObjectURL = disposePreview;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  });

  it("shows the amount and copies only the transfer alias", async () => {
    writeText.mockResolvedValueOnce(undefined);
    show();

    // Testing Library collapses the non-breaking space formatPrice uses.
    expect(
      screen.getByText(formatPrice(5000).replace(/\s/g, " ")),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Copiar alias" }));

    expect(writeText).toHaveBeenCalledExactlyOnceWith("manuel.turnos");
    expect(await screen.findByText("Alias copiado")).toBeVisible();
    expect(fetchProof).not.toHaveBeenCalled();
  });

  it("does not direct a new transfer if the alias is missing but accepts a receipt", () => {
    show(deposit(null));

    expect(screen.getByText(/No transfieras/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Copiar alias" }),
    ).not.toBeInTheDocument();
    chooseReceipt();
    expect(
      screen.getByRole("button", { name: "Enviar comprobante" }),
    ).toBeEnabled();
  });

  it("accepts PDF with its filename rather than a broken image preview", () => {
    show();
    const input = screen.getByLabelText("Comprobante de la transferencia");
    expect(input.getAttribute("accept")).toContain(".pdf");
    fireEvent.change(input, { target: { files: [pdf] } });
    expect(screen.getByText("receipt.pdf")).toBeVisible();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enviar comprobante" }),
    ).toBeEnabled();
  });

  it("previews the selected file, submits only the token and file, and shows success", async () => {
    let reply: (response: Response) => void = () => undefined;
    fetchProof.mockReturnValueOnce(
      new Promise((resolve) => {
        reply = resolve;
      }),
    );
    show();

    expect(
      screen.getByRole("button", { name: "Enviar comprobante" }),
    ).toBeDisabled();
    chooseReceipt();
    expect(createPreview).toHaveBeenCalledExactlyOnceWith(receipt);
    expect(
      screen.getByRole("img", { name: "Vista previa del comprobante" }),
    ).toHaveAttribute("src", previewUrl);
    fireEvent.click(screen.getByRole("button", { name: "Enviar comprobante" }));

    expect(
      screen.getByRole("button", { name: "Enviando comprobante…" }),
    ).toBeDisabled();
    expect(
      screen.getByLabelText("Comprobante de la transferencia"),
    ).toBeDisabled();
    expect(fetchProof).toHaveBeenCalledOnce();
    const [path, options] = fetchProof.mock.calls[0] ?? [];
    expect(path).toBe("/api/deposit-proof");
    expect(options?.method).toBe("POST");
    expect(options?.body).toBeInstanceOf(FormData);
    if (!(options?.body instanceof FormData))
      throw new Error("Expected multipart form data");
    expect(Array.from(options.body.keys())).toEqual(["token", "file"]);
    expect(options.body.get("token")).toBe("private-booking-token");
    expect(options.body.get("file")).toBe(receipt);

    reply(Response.json({ ok: true }));
    expect(
      await screen.findByText(
        "Recibimos tu comprobante, el profesional lo va a revisar",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    // The preview is revoked in an effect cleanup, which can land after the success text.
    await waitFor(() =>
      expect(disposePreview).toHaveBeenCalledExactlyOnceWith(previewUrl),
    );
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("keeps a failed receipt available for retry and shows the server message", async () => {
    fetchProof.mockResolvedValueOnce(
      Response.json(
        { message: "El comprobante no es una imagen válida." },
        { status: 400 },
      ),
    );
    show();
    chooseReceipt();
    fireEvent.click(screen.getByRole("button", { name: "Enviar comprobante" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El comprobante no es una imagen válida.",
    );
    expect(
      screen.getByRole("img", { name: "Vista previa del comprobante" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Enviar comprobante" }),
    ).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
    expect(disposePreview).not.toHaveBeenCalled();
  });

  it("refreshes the booking when the server refuses a stale hold", async () => {
    fetchProof.mockResolvedValueOnce(
      Response.json(
        { message: "El horario ya no está disponible." },
        { status: 412 },
      ),
    );
    show();
    chooseReceipt();
    fireEvent.click(screen.getByRole("button", { name: "Enviar comprobante" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El horario ya no está disponible.",
    );
    expect(refresh).toHaveBeenCalledOnce();
    expect(
      screen.queryByText(/Recibimos tu comprobante/),
    ).not.toBeInTheDocument();
  });

  it("does not upload a file larger than four megabytes", () => {
    show();
    chooseReceipt(
      new File([new Uint8Array(4 * 1024 * 1024 + 1)], "big.png", {
        type: "image/png",
      }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "El comprobante no puede pesar más de 4 MB.",
    );
    expect(
      screen.getByRole("button", { name: "Enviar comprobante" }),
    ).toBeDisabled();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(fetchProof).not.toHaveBeenCalled();
  });

  it("keeps the upload open when a fast device clock reaches zero before the server expires the hold", async () => {
    vi.useFakeTimers();
    show({ ...deposit(), holdExpiresAt: new Date(Date.now() + 2000) });
    chooseReceipt();
    expect(screen.getByRole("timer")).toHaveTextContent("00:02");

    await act(() => vi.advanceTimersByTimeAsync(2000));

    // Only the server decides expiry: ask it, but keep the form meanwhile.
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Se liberó tu reserva porque no recibimos la seña/),
    ).not.toBeInTheDocument();
    fetchProof.mockResolvedValueOnce(Response.json({ ok: true }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar comprobante" }));
    expect(fetchProof).toHaveBeenCalledOnce();
  });

  it("counts down against the server clock when the device clock runs ahead", () => {
    vi.useFakeTimers();
    // The device is ten minutes ahead: by its clock the hold already elapsed.
    const serverNow = new Date(Date.now() - 600_000);
    show({
      ...deposit(),
      serverNow,
      holdExpiresAt: new Date(serverNow.getTime() + 120_000),
    });
    expect(screen.getByRole("timer")).toHaveTextContent("02:00");
    expect(refresh).not.toHaveBeenCalled();
  });
});
