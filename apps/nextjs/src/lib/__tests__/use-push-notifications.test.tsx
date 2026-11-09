import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePushNotifications, usePushResync } from "../use-push-notifications";

const api = vi.hoisted(() => ({
  publicKey: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    push: {
      publicKey: {
        queryOptions: () => ({
          queryKey: ["push-key"],
          queryFn: api.publicKey,
        }),
      },
      subscribe: {
        mutationOptions: (o: object = {}) => ({
          mutationFn: api.subscribe,
          ...o,
        }),
      },
      unsubscribe: {
        mutationOptions: (o: object = {}) => ({
          mutationFn: api.unsubscribe,
          ...o,
        }),
      },
    },
  }),
}));

const KEY = "aGk_"; // decodes to [104, 105, 63]
const KEY_BYTES = [104, 105, 63];
const browserSub = (
  endpoint = "https://fcm.googleapis.com/fcm/send/1",
  keyBytes = KEY_BYTES,
) => ({
  endpoint,
  options: { applicationServerKey: new Uint8Array(keyBytes).buffer },
  toJSON: () => ({ endpoint, keys: { p256dh: "BNcR", auth: "tBHI" } }),
  unsubscribe: vi.fn(() => Promise.resolve(true)),
});

let existing: ReturnType<typeof browserSub> | null;
let created: ReturnType<typeof browserSub> | null;
const pushManager = {
  getSubscription: vi.fn(() => Promise.resolve(existing)),
  subscribe: vi.fn(() => {
    created = browserSub();
    return Promise.resolve(created);
  }),
};
const registration = { pushManager };
const notification = {
  permission: "default" as NotificationPermission,
  requestPermission: vi.fn(),
};

const install = () => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: vi.fn(() => Promise.resolve(registration)),
      ready: Promise.resolve(registration),
    },
  });
  Object.assign(window, {
    PushManager: class {},
    Notification: notification,
    // jsdom has no matchMedia; a browser tab (not the installed app).
    matchMedia: () => ({ matches: false }),
  });
};

const wrapper = ({ children }: { children: React.ReactNode }) => (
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
    {children}
  </QueryClientProvider>
);

describe("usePushNotifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    install();
    existing = null;
    notification.permission = "default";
    api.publicKey.mockResolvedValue(KEY);
    api.subscribe.mockResolvedValue(undefined);
    api.unsubscribe.mockResolvedValue(undefined);
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("is unavailable when the server has push turned off", async () => {
    api.publicKey.mockResolvedValue(null);
    const { result } = renderHook(() => usePushNotifications(), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("unavailable"));
  });

  it("turns notices on: permission, browser subscription with the server key, then the API", async () => {
    notification.requestPermission.mockResolvedValue("granted");
    const { result } = renderHook(() => usePushNotifications(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([104, 105, 63]),
    });
    expect(api.subscribe).toHaveBeenCalledWith(
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/1",
        p256dh: "BNcR",
        auth: "tBHI",
        userAgent: navigator.userAgent,
      },
      expect.anything(),
    );
    expect(result.current.status).toBe("on");
  });

  it("stops at a denied permission without subscribing", async () => {
    notification.requestPermission.mockResolvedValue("denied");
    const { result } = renderHook(() => usePushNotifications(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
    expect(result.current.status).toBe("denied");
  });

  it("shows the server's message when saving the device fails", async () => {
    notification.requestPermission.mockResolvedValue("granted");
    api.subscribe.mockRejectedValue(
      new TRPCClientError(
        "No pudimos activar las notificaciones en este dispositivo. Probá de nuevo.",
      ),
    );
    const { result } = renderHook(() => usePushNotifications(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(result.current.status).toBe("off");
    expect(result.current.error).toBe(
      "No pudimos activar las notificaciones en este dispositivo. Probá de nuevo.",
    );
    // The browser drops it too, so a reload does not claim notices are on.
    expect(created?.unsubscribe).toHaveBeenCalled();
  });

  it("shows a Spanish message, not the browser's, when the browser fails", async () => {
    notification.requestPermission.mockResolvedValue("granted");
    pushManager.subscribe.mockRejectedValueOnce(
      new DOMException(
        "Subscription failed - no active Service Worker",
        "AbortError",
      ),
    );
    const { result } = renderHook(() => usePushNotifications(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(result.current.error).toBe(
      "No pudimos activar los avisos. Probá de nuevo.",
    );
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it("treats a subscription made with an old server key as off and replaces it on enable", async () => {
    notification.permission = "granted";
    notification.requestPermission.mockResolvedValue("granted");
    existing = browserSub("https://fcm.googleapis.com/fcm/send/old", [1, 2, 3]);
    const stale = existing;
    const { result } = renderHook(() => usePushNotifications(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(stale.unsubscribe).toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalled();
    expect(result.current.status).toBe("on");
  });

  it("turns notices off on the server and in the browser", async () => {
    notification.permission = "granted";
    existing = browserSub();
    const sub = existing;
    const { result } = renderHook(() => usePushNotifications(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("on"));

    await act(() => result.current.disable());

    expect(api.unsubscribe).toHaveBeenCalledWith(
      { endpoint: sub.endpoint },
      expect.anything(),
    );
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(result.current.status).toBe("off");
  });

  it("unsubscribes the browser before the server, so a failed server step cannot revive notices", async () => {
    notification.permission = "granted";
    existing = browserSub();
    const sub = existing;
    api.unsubscribe.mockRejectedValue(new Error("Probá de nuevo."));
    const { result } = renderHook(() => usePushNotifications(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("on"));

    await act(() => result.current.disable());

    // The browser no longer holds a subscription: resync has nothing to revive
    // and the server row dies on the next send (410).
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(result.current.status).toBe("off");
  });

  it("reports a failed key lookup as an error the barber can retry, not as push being off", async () => {
    api.publicKey.mockRejectedValueOnce(new Error("network"));
    const { result } = renderHook(() => usePushNotifications(), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("error"));
    api.publicKey.mockResolvedValue(KEY);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("off"));
  });

  it("renders 'loading' first, as the server does, whatever this browser supports", () => {
    // A browser without the Push API: the client would say "unsupported".
    Reflect.deleteProperty(window, "PushManager");
    const Probe = () => <p>{usePushNotifications().status}</p>;

    // Server-side style render: no effects run, so this is the first paint.
    const html = renderToString(wrapper({ children: <Probe /> }));

    expect(html).toContain("loading");
  });

  it("reports a blocked permission as denied", async () => {
    notification.permission = "denied";
    const { result } = renderHook(() => usePushNotifications(), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("denied"));
  });
});

describe("usePushResync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    install();
    api.publicKey.mockResolvedValue(KEY);
    api.subscribe.mockResolvedValue(undefined);
  });

  it("re-registers the browser's current subscription when the app opens", async () => {
    notification.permission = "granted";
    existing = browserSub("https://fcm.googleapis.com/fcm/send/rotated");
    renderHook(() => usePushResync(), { wrapper });

    await waitFor(() =>
      expect(api.subscribe).toHaveBeenCalledWith(
        expect.objectContaining({
          endpoint: "https://fcm.googleapis.com/fcm/send/rotated",
        }),
        expect.anything(),
      ),
    );
  });

  it("does not re-register a subscription made with an old server key", async () => {
    notification.permission = "granted";
    existing = browserSub("https://fcm.googleapis.com/fcm/send/old", [1, 2, 3]);
    renderHook(() => usePushResync(), { wrapper });

    await waitFor(() => expect(pushManager.getSubscription).toHaveBeenCalled());
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it("does nothing when the barber never turned notices on", async () => {
    notification.permission = "default";
    existing = null;
    renderHook(() => usePushResync(), { wrapper });
    await act(() => new Promise((r) => setTimeout(r, 20)));

    // Not even the key is fetched: nothing to re-sync without a permission.
    expect(api.publicKey).not.toHaveBeenCalled();
    expect(pushManager.getSubscription).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
  });
});
