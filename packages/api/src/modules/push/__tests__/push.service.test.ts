import { beforeEach, describe, expect, it, vi } from "vitest";

import { UnconfirmedSendError } from "../../../lib/unconfirmed-send-error";
import { createPushService } from "../push.service";

const DEVICE = {
  endpoint: "https://push.example/1",
  p256dh: "BNcR",
  auth: "tBHI",
};
const NOTICE = { title: "Nuevo turno", body: "Juan", url: "/agenda" };

const createTestService = (
  opts: { configured?: boolean } = { configured: true },
) => {
  const repository = {
    upsert: vi.fn(),
    deactivate: vi.fn(),
    listActive: vi.fn(),
  };
  const sender = { send: vi.fn() };
  const log = vi.fn();
  const service = createPushService({
    repository,
    sender: opts.configured ? sender : null,
    publicKey: opts.configured ? "BPublic" : null,
    log,
  });
  return { service, repository, sender, log };
};

describe("push service", () => {
  beforeEach(() => vi.resetAllMocks());

  it("exposes the public key, or null when push is not configured", () => {
    expect(createTestService().service.publicKey()).toBe("BPublic");
    expect(
      createTestService({ configured: false }).service.publicKey(),
    ).toBeNull();
  });

  it("subscribes and unsubscribes the device of the signed-in barber", async () => {
    const { service, repository } = createTestService();
    repository.upsert.mockResolvedValue(true);

    await service.subscribe("acc_1", "pro_1", {
      ...DEVICE,
      userAgent: "Mozilla",
    });
    await service.unsubscribe("acc_1", "pro_1", DEVICE.endpoint);

    expect(repository.upsert).toHaveBeenCalledWith("acc_1", "pro_1", {
      ...DEVICE,
      userAgent: "Mozilla",
    });
    expect(repository.deactivate).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      DEVICE.endpoint,
    );
  });

  it("says so, instead of answering success, when the device was not saved", async () => {
    const { service, repository, log } = createTestService();
    repository.upsert.mockResolvedValue(false);

    await expect(
      service.subscribe("acc_1", "pro_1", DEVICE),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        "No pudimos activar las notificaciones en este dispositivo. Probá de nuevo.",
    });
    expect(log).toHaveBeenCalledWith(
      "push: subscribe refused, endpoint held with other keys",
      DEVICE.endpoint,
    );
  });

  it("refuses to subscribe while push is not configured", async () => {
    const { service, repository } = createTestService({ configured: false });

    await expect(
      service.subscribe("acc_1", "pro_1", DEVICE),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "Las notificaciones no están disponibles",
    });
    expect(repository.upsert).not.toHaveBeenCalled();
  });

  it("sends the notice to every active device of the barber", async () => {
    const { service, repository, sender } = createTestService();
    const other = { ...DEVICE, endpoint: "https://push.example/2" };
    repository.listActive.mockResolvedValue([DEVICE, other]);
    sender.send.mockResolvedValue({ ok: true });

    await service.notifyBarber("acc_1", "pro_1", NOTICE);

    expect(repository.listActive).toHaveBeenCalledWith("acc_1", "pro_1");
    expect(sender.send).toHaveBeenCalledWith(DEVICE, NOTICE);
    expect(sender.send).toHaveBeenCalledWith(other, NOTICE);
    expect(repository.deactivate).not.toHaveBeenCalled();
  });

  it("logs a failed send with its cause, so a bad VAPID key is visible", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.listActive.mockResolvedValue([DEVICE]);
    sender.send.mockResolvedValue({ ok: false, gone: false, error: "403" });

    await service.notifyBarber("acc_1", "pro_1", NOTICE);

    expect(log).toHaveBeenCalledWith("push: send failed", "403");
  });

  it("keeps a device whose push timed out and still finishes the others", async () => {
    const { service, repository, sender, log } = createTestService();
    const other = { ...DEVICE, endpoint: "https://push.example/2" };
    repository.listActive.mockResolvedValue([DEVICE, other]);
    let finishOther: (value: unknown) => void = () => undefined;
    sender.send
      .mockRejectedValueOnce(
        new UnconfirmedSendError("Push", "push exceeded 3000ms"),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finishOther = resolve;
        }),
      );

    const notified = service.notifyBarber("acc_1", "pro_1", NOTICE);
    let done = false;
    void notified.then(() => {
      done = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);

    finishOther({ ok: false, gone: true, error: "410" });
    await notified;

    expect(log).toHaveBeenCalledWith(
      "push: send unconfirmed",
      expect.any(UnconfirmedSendError),
    );
    expect(log).not.toHaveBeenCalledWith(
      "push: could not notify the barber",
      expect.anything(),
    );
    expect(repository.deactivate).toHaveBeenCalledTimes(1);
    expect(repository.deactivate).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      other.endpoint,
    );
  });

  it("turns off only the devices the push service dropped", async () => {
    const { service, repository, sender } = createTestService();
    const other = { ...DEVICE, endpoint: "https://push.example/2" };
    repository.listActive.mockResolvedValue([DEVICE, other]);
    sender.send
      .mockResolvedValueOnce({ ok: false, gone: true, error: "410" })
      .mockResolvedValueOnce({ ok: false, gone: false, error: "500" });

    await service.notifyBarber("acc_1", "pro_1", NOTICE);

    expect(repository.deactivate).toHaveBeenCalledTimes(1);
    expect(repository.deactivate).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      DEVICE.endpoint,
    );
  });

  it("never throws: a failing lookup or cleanup is logged and swallowed", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.listActive.mockRejectedValueOnce(new Error("db down"));

    await expect(
      service.notifyBarber("acc_1", "pro_1", NOTICE),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);

    repository.listActive.mockResolvedValue([DEVICE]);
    sender.send.mockResolvedValue({ ok: false, gone: true, error: "410" });
    repository.deactivate.mockRejectedValue(new Error("db down"));
    await expect(
      service.notifyBarber("acc_1", "pro_1", NOTICE),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenLastCalledWith(
      "push: could not deactivate a dropped device",
      expect.any(Error),
    );
  });

  it("does nothing when push is not configured", async () => {
    const { service, repository } = createTestService({ configured: false });

    await service.notifyBarber("acc_1", "pro_1", NOTICE);

    expect(repository.listActive).not.toHaveBeenCalled();
  });
});
