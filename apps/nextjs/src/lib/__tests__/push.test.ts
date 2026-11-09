import { afterEach, describe, expect, it, vi } from "vitest";

import {
  pushRegistration,
  pushSupport,
  urlBase64ToUint8Array,
  usesKey,
} from "../push";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";

const env = (over: Partial<Parameters<typeof pushSupport>[0]> = {}) => ({
  userAgent: ANDROID,
  standalone: false,
  maxTouchPoints: 0,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  ...over,
});

describe("pushSupport", () => {
  it("is supported on a browser with service workers and the Push API", () => {
    expect(pushSupport(env())).toBe("supported");
  });

  it("asks iPhone users to install the app first (Safari only pushes from the home screen)", () => {
    expect(
      pushSupport(
        env({
          userAgent: IPHONE,
          hasPushManager: false,
          hasNotification: false,
        }),
      ),
    ).toBe("needs-install");
    expect(pushSupport(env({ userAgent: IPHONE, standalone: true }))).toBe(
      "supported",
    );
  });

  it("treats an iPad (which reports a Mac user agent) like an iPhone", () => {
    const IPAD =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
    expect(
      pushSupport(
        env({ userAgent: IPAD, maxTouchPoints: 5, hasPushManager: false }),
      ),
    ).toBe("needs-install");
    // A real Mac has no touch points and Safari 16+ supports push in a tab.
    expect(pushSupport(env({ userAgent: IPAD, maxTouchPoints: 0 }))).toBe(
      "supported",
    );
  });

  it("is unsupported when the browser lacks the APIs", () => {
    expect(pushSupport(env({ hasServiceWorker: false }))).toBe("unsupported");
    expect(pushSupport(env({ hasPushManager: false }))).toBe("unsupported");
  });
});

describe("urlBase64ToUint8Array", () => {
  it("decodes a base64url VAPID key, padding included", () => {
    // "hi?" -> base64 "aGk/" -> base64url "aGk_"
    expect(Array.from(urlBase64ToUint8Array("aGk_"))).toEqual([104, 105, 63]);
    expect(Array.from(urlBase64ToUint8Array("aGk"))).toEqual([104, 105]);
  });
});

describe("usesKey", () => {
  const sub = (key: number[] | null) => ({
    options: {
      applicationServerKey: key ? new Uint8Array(key).buffer : null,
    },
  });

  it("matches a subscription made with the same key", () => {
    expect(usesKey(sub([104, 105, 63]), "aGk_")).toBe(true);
  });

  it("does not match a subscription made with another key", () => {
    expect(usesKey(sub([1, 2, 3]), "aGk_")).toBe(false);
    expect(usesKey(sub([104, 105]), "aGk_")).toBe(false);
  });

  it("trusts a browser that does not report the key", () => {
    expect(usesKey(sub(null), "aGk_")).toBe(true);
  });
});

describe("pushRegistration", () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("waits for the active worker: register() resolves before it can subscribe", async () => {
    const installing = { active: null };
    const active = { active: {} };
    const register = vi.fn().mockResolvedValue(installing);
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register, ready: Promise.resolve(active) },
    });

    await expect(pushRegistration()).resolves.toBe(active);
    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("gives up when the worker never activates (a failed install), instead of hanging", async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        register: vi.fn().mockResolvedValue({}),
        ready: new Promise(() => undefined),
      },
    });

    const result = expect(pushRegistration()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
  });
});
