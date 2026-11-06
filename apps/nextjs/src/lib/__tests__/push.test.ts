import { describe, expect, it } from "vitest";

import { pushSupport, urlBase64ToUint8Array } from "../push";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";

const env = (over: Partial<Parameters<typeof pushSupport>[0]> = {}) => ({
  userAgent: ANDROID,
  standalone: false,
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
        env({ userAgent: IPHONE, hasPushManager: false, hasNotification: false }),
      ),
    ).toBe("needs-install");
    expect(pushSupport(env({ userAgent: IPHONE, standalone: true }))).toBe(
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
