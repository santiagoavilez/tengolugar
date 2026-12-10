import { beforeEach, describe, expect, it, vi } from "vitest";

import { UnconfirmedSendError } from "../unconfirmed-send-error";
import { createWebPushSender } from "../web-push-sender";

const webpush = vi.hoisted(() => ({ sendNotification: vi.fn() }));
vi.mock("web-push", () => ({ default: webpush }));

const KEYS = {
  publicKey: "BPublic",
  privateKey: "private",
  subject: "mailto:soporte@example.com",
};
const DEVICE = {
  endpoint: "https://push.example/1",
  p256dh: "BNcR",
  auth: "tBHI",
};
const NOTICE = { title: "Nuevo turno", body: "Juan", url: "/agenda" };

describe("web push sender", () => {
  beforeEach(() => vi.resetAllMocks());

  it("keeps the notice for a day by default, or for the given TTL", async () => {
    webpush.sendNotification.mockResolvedValue({ statusCode: 201 });
    const sender = createWebPushSender(KEYS);

    await sender.send(DEVICE, NOTICE);
    await sender.send(DEVICE, NOTICE, { ttlSeconds: 600 });

    expect(webpush.sendNotification.mock.calls.map((c) => c[2].TTL)).toEqual([
      86_400, 600,
    ]);
  });

  it("sends the notice as JSON with this sender's VAPID keys", async () => {
    webpush.sendNotification.mockResolvedValue({ statusCode: 201 });

    const result = await createWebPushSender(KEYS).send(DEVICE, NOTICE);

    expect(result).toEqual({ ok: true });
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      { endpoint: DEVICE.endpoint, keys: { p256dh: "BNcR", auth: "tBHI" } },
      JSON.stringify(NOTICE),
      expect.objectContaining({ vapidDetails: KEYS }),
    );
  });

  it("reports a device the push service dropped (404/410) as gone", async () => {
    webpush.sendNotification.mockRejectedValueOnce({ statusCode: 410 });
    webpush.sendNotification.mockRejectedValueOnce({ statusCode: 404 });
    webpush.sendNotification.mockRejectedValueOnce({ statusCode: 500 });
    const sender = createWebPushSender(KEYS);

    expect(await sender.send(DEVICE, NOTICE)).toMatchObject({
      ok: false,
      gone: true,
    });
    expect(await sender.send(DEVICE, NOTICE)).toMatchObject({
      ok: false,
      gone: true,
    });
    expect(await sender.send(DEVICE, NOTICE)).toEqual({
      ok: false,
      gone: false,
      error: "status 500",
    });
  });

  it("gives up on a push service that does not answer in time", async () => {
    webpush.sendNotification.mockReturnValue(new Promise(() => undefined));

    const sent = createWebPushSender(KEYS, { timeoutMs: 5 }).send(
      DEVICE,
      NOTICE,
    );

    await expect(sent).rejects.toBeInstanceOf(UnconfirmedSendError);
    await expect(sent).rejects.toThrow(
      /^Push delivery unconfirmed: push exceeded 5ms$/,
    );
  });
});
