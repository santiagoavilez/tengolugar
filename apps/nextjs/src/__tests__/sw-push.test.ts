import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// Runs the real public/sw.js against a fake worker scope and fires its events.
const ORIGIN = "https://turnos.example";

type Listener = (event: Record<string, unknown>) => void;

const loadWorker = (windows: { url: string }[] = []) => {
  const listeners: Record<string, Listener> = {};
  const showNotification = vi.fn(() => Promise.resolve());
  const opened = vi.fn((url: string) => Promise.resolve({ url }));
  const navigate = vi.fn((url: string) => Promise.resolve({ url }));
  const windowClients = windows.map((w) => ({
    url: w.url,
    focus: vi.fn(function (this: unknown) {
      return Promise.resolve(this);
    }),
    navigate,
  }));
  const self = {
    addEventListener: (type: string, fn: Listener) => (listeners[type] = fn),
    registration: { showNotification },
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  const clients = {
    matchAll: vi.fn(() => Promise.resolve(windowClients)),
    openWindow: opened,
  };
  const code = readFileSync(
    path.join(__dirname, "../../public/sw.js"),
    "utf8",
  );
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  new Function("self", "clients", "caches", "fetch", code)(
    self,
    clients,
    {},
    vi.fn(),
  );

  const fire = async (type: string, event: Record<string, unknown>) => {
    let work: Promise<unknown> = Promise.resolve();
    listeners[type]?.({
      ...event,
      waitUntil: (p: Promise<unknown>) => (work = p),
    });
    await work;
  };
  return { fire, showNotification, opened, navigate, windowClients };
};

const pushEvent = (payload: unknown) => ({
  data: { json: () => payload },
});

describe("service worker: push", () => {
  it("shows the notice with its text and keeps where a tap should go", async () => {
    const sw = loadWorker();

    await sw.fire(
      "push",
      pushEvent({
        title: "Nuevo turno",
        body: "Juan · Corte · lun 9/11 10:00",
        url: "/agenda?fecha=2026-11-09",
      }),
    );

    expect(sw.showNotification).toHaveBeenCalledWith(
      "Nuevo turno",
      expect.objectContaining({
        body: "Juan · Corte · lun 9/11 10:00",
        icon: "/icons/icon-192x192.png",
        data: { url: "/agenda?fecha=2026-11-09" },
      }),
    );
  });

  it("ignores a push without a readable payload", async () => {
    const sw = loadWorker();

    await sw.fire("push", { data: null });
    await sw.fire("push", {
      data: {
        json: () => {
          throw new Error("not json");
        },
      },
    });

    expect(sw.showNotification).not.toHaveBeenCalled();
  });
});

describe("service worker: tapping a notice", () => {
  const click = (url: string | undefined) => ({
    notification: { close: vi.fn(), data: url ? { url } : {} },
  });

  it("opens the app on that day when no window is open", async () => {
    const sw = loadWorker();

    await sw.fire("notificationclick", click("/agenda?fecha=2026-11-09"));

    expect(sw.opened).toHaveBeenCalledWith(
      `${ORIGIN}/agenda?fecha=2026-11-09`,
    );
  });

  it("reuses an open window of the app instead of opening another", async () => {
    const sw = loadWorker([{ url: `${ORIGIN}/agenda` }]);

    await sw.fire("notificationclick", click("/agenda?fecha=2026-11-09"));

    expect(sw.windowClients[0]?.focus).toHaveBeenCalled();
    expect(sw.navigate).toHaveBeenCalledWith(
      `${ORIGIN}/agenda?fecha=2026-11-09`,
    );
    expect(sw.opened).not.toHaveBeenCalled();
  });

  it("opens a new window when the open one is not controlled by this worker", async () => {
    const sw = loadWorker([{ url: `${ORIGIN}/agenda` }]);
    // WindowClient.navigate rejects for a page this worker does not control.
    sw.navigate.mockRejectedValue(new TypeError("not controlled"));

    await sw.fire("notificationclick", click("/agenda?fecha=2026-11-09"));

    expect(sw.opened).toHaveBeenCalledWith(
      `${ORIGIN}/agenda?fecha=2026-11-09`,
    );
  });

  it("never leaves the app's origin", async () => {
    const sw = loadWorker();

    await sw.fire("notificationclick", click("https://evil.example/phish"));

    expect(sw.opened).toHaveBeenCalledWith(`${ORIGIN}/agenda`);
  });
});
