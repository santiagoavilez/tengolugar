import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BookingReminder } from "../booking-reminder";

const api = vi.hoisted(() => ({
  publicKey: vi.fn(),
  status: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    bookingReminder: {
      publicKey: {
        queryOptions: () => ({ queryKey: ["key"], queryFn: api.publicKey }),
      },
      status: {
        queryOptions: (input: unknown) => ({
          queryKey: ["reminder", "status", input],
          queryFn: () => api.status(input),
        }),
        pathFilter: () => ({ queryKey: ["reminder", "status"] }),
      },
      subscribe: {
        mutationOptions: (o: object) => ({ mutationFn: api.subscribe, ...o }),
      },
      unsubscribe: {
        mutationOptions: (o: object) => ({
          mutationFn: api.unsubscribe,
          ...o,
        }),
      },
    },
  }),
}));

// A real-looking base64url VAPID key; the browser subscription reports it back.
const KEY = "BAQIDA";
const keyBytes = Uint8Array.from(atob("BAQIDA=="), (c) => c.charCodeAt(0));
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/1",
  options: { applicationServerKey: keyBytes.buffer },
  toJSON: () => ({ keys: { p256dh: "BNcR", auth: "tBHI" } }),
  unsubscribe: vi.fn(),
};
const pushManager = {
  getSubscription: vi.fn(),
  subscribe: vi.fn(),
};
const requestPermission = vi.fn();

const stubPushBrowser = (permission: NotificationPermission = "default") => {
  vi.stubGlobal("PushManager", vi.fn());
  vi.stubGlobal(
    "Notification",
    Object.assign(vi.fn(), {
      permission,
      requestPermission,
    }),
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn().mockResolvedValue({ pushManager: null }),
      ready: Promise.resolve({ pushManager }),
    },
  });
};

const wrap = (deposit = false) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <BookingReminder token="tok_123" deposit={deposit} />
    </QueryClientProvider>,
  );

describe("booking reminder", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.publicKey.mockResolvedValue(KEY);
    api.status.mockResolvedValue({ on: false });
    api.subscribe.mockResolvedValue(undefined);
    api.unsubscribe.mockResolvedValue(undefined);
    pushManager.getSubscription.mockResolvedValue(null);
    pushManager.subscribe.mockResolvedValue(subscription);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("shows nothing where the browser has no Push API", async () => {
    const { container } = wrap();
    await waitFor(() => expect(api.publicKey).not.toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("offers the deposit notice without prompting for permission until the customer opts in", async () => {
    stubPushBrowser();
    wrap(true);

    expect(
      await screen.findByRole("button", { name: "Avisarme por notificación" }),
    ).toBeEnabled();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it("asks the browser only after the tap, then saves this device for the booking", async () => {
    stubPushBrowser();
    requestPermission.mockResolvedValue("granted");
    wrap();

    const button = await screen.findByRole("button", {
      name: "Avisame antes del turno",
    });
    expect(requestPermission).not.toHaveBeenCalled();
    api.status.mockResolvedValue({ on: true });
    fireEvent.click(button);

    await waitFor(() =>
      expect(api.subscribe).toHaveBeenCalledWith(
        {
          token: "tok_123",
          endpoint: subscription.endpoint,
          p256dh: "BNcR",
          auth: "tBHI",
        },
        expect.anything(),
      ),
    );
    expect(
      await screen.findByText("Te avisamos antes del turno"),
    ).toBeInTheDocument();
  });

  it("reuses the device's existing subscription (the barber's notices share it)", async () => {
    stubPushBrowser("granted");
    requestPermission.mockResolvedValue("granted");
    pushManager.getSubscription.mockResolvedValue(subscription);
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Avisame antes del turno" }),
    );

    await waitFor(() => expect(api.subscribe).toHaveBeenCalled());
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
  });

  it("shows a Spanish message, not the browser's, when subscribing fails", async () => {
    stubPushBrowser();
    requestPermission.mockResolvedValue("granted");
    pushManager.subscribe.mockRejectedValue(
      new DOMException(
        "Subscription failed - no active Service Worker",
        "AbortError",
      ),
    );
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Avisame antes del turno" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos activar el aviso. Probá de nuevo.",
    );
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it("explains a blocked permission and saves nothing", async () => {
    stubPushBrowser();
    requestPermission.mockResolvedValue("denied");
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Avisame antes del turno" }),
    );

    expect(
      await screen.findByText(/Bloqueaste las notificaciones/),
    ).toBeInTheDocument();
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it("turns off on the server only, keeping the browser subscription", async () => {
    stubPushBrowser("granted");
    api.status.mockResolvedValue({ on: true });
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Desactivar" }));

    await waitFor(() =>
      expect(api.unsubscribe).toHaveBeenCalledWith(
        { token: "tok_123" },
        expect.anything(),
      ),
    );
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
  });

  it("shows the abuse limit's message when turning off is refused by it", async () => {
    stubPushBrowser("granted");
    api.status.mockResolvedValue({ on: true });
    api.unsubscribe.mockRejectedValue(
      Object.assign(
        new Error("Demasiados intentos. Probá de nuevo más tarde."),
        {
          data: { code: "TOO_MANY_REQUESTS" },
        },
      ),
    );
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Desactivar" }));

    expect(
      await screen.findByText("Demasiados intentos. Probá de nuevo más tarde."),
    ).toBeInTheDocument();
  });

  it("shows nothing when push is off on the server", async () => {
    stubPushBrowser();
    api.publicKey.mockResolvedValue(null);
    const { container } = wrap();

    await waitFor(() => expect(api.publicKey).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
