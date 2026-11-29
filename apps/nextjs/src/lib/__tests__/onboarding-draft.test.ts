import { describe, expect, it, vi } from "vitest";

import {
  clearDraft,
  DRAFT_KEY,
  hydrateDraft,
  readDraft,
  saveDraft,
} from "../onboarding-draft";

const draft = {
  version: 1 as const,
  name: "Estudio Luz",
  service: { name: "Manicura", durationMin: 45 },
  hours: { days: [1, 6], startMinute: 540, endMinute: 1080 },
};

function setup(raw: string | null = JSON.stringify(draft)) {
  const storage = {
    getItem: vi.fn(() => raw),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };
  return {
    storage,
    getStorage: () => storage,
    createService: vi.fn().mockResolvedValue(undefined),
    setWeekly: vi.fn().mockResolvedValue(undefined),
    report: vi.fn(),
  };
}

describe("draft storage", () => {
  it("reads a complete draft and saves or clears validated checkpoints", () => {
    const { getStorage, storage } = setup();
    expect(readDraft(getStorage)).toEqual({ status: "valid", draft });

    const checkpoint = { version: 1 as const, name: "Estudio Luz" };
    expect(saveDraft(getStorage, checkpoint)).toBe(true);
    expect(storage.setItem).toHaveBeenCalledWith(
      DRAFT_KEY,
      JSON.stringify(checkpoint),
    );
    expect(readDraft(setup(JSON.stringify(checkpoint)).getStorage)).toEqual({
      status: "valid",
      draft: checkpoint,
    });
    clearDraft(getStorage);
    expect(storage.removeItem).toHaveBeenCalledWith(DRAFT_KEY);
  });

  it.each([
    "{",
    JSON.stringify({ ...draft, version: 2 }),
    JSON.stringify({ version: 1, name: 42 }),
    JSON.stringify({ ...draft, service: { name: "Manicura" } }),
    JSON.stringify({ ...draft, hours: { ...draft.hours, days: [7] } }),
    JSON.stringify({ ...draft, hours: { ...draft.hours, days: [1, 1] } }),
    JSON.stringify({ ...draft, hours: { ...draft.hours, startMinute: -1 } }),
    JSON.stringify({ ...draft, hours: { ...draft.hours, endMinute: 1441 } }),
    JSON.stringify({ ...draft, hours: { ...draft.hours, endMinute: 540 } }),
  ])("rejects invalid stored data: %s", (raw) => {
    expect(readDraft(setup(raw).getStorage)).toMatchObject({
      status: "invalid",
    });
  });

  it("contains errors from storage access, reads, writes and removal", () => {
    const error = new Error("Storage denied");
    const getStorage = () => {
      throw error;
    };
    expect(readDraft(getStorage)).toEqual({ status: "unavailable", error });
    const { getStorage: getBrokenStore, storage } = setup();
    for (const method of Object.values(storage))
      method.mockImplementation(() => {
        throw error;
      });
    expect(readDraft(getBrokenStore)).toEqual({ status: "unavailable", error });
    expect(saveDraft(getBrokenStore, draft)).toBe(false);
    expect(() => clearDraft(getBrokenStore)).not.toThrow();
  });
});

describe("hydrateDraft", () => {
  it("creates one service, one row per selected day, then clears the draft", async () => {
    const ports = setup();
    await expect(hydrateDraft(ports)).resolves.toBe(true);
    expect(ports.createService).toHaveBeenCalledExactlyOnceWith({
      name: "Manicura",
      durationMin: 45,
      price: 0,
    });
    expect(ports.setWeekly).toHaveBeenCalledExactlyOnceWith({
      rows: [
        { dayOfWeek: 1, startMinute: 540, endMinute: 1080 },
        { dayOfWeek: 6, startMinute: 540, endMinute: 1080 },
      ],
    });
    expect(ports.createService).toHaveBeenCalledBefore(ports.setWeekly);
    expect(ports.setWeekly).toHaveBeenCalledBefore(ports.storage.removeItem);
    expect(ports.storage.removeItem).toHaveBeenCalledWith(DRAFT_KEY);
    expect(ports.report).not.toHaveBeenCalled();
  });

  it("reports and clears a malformed draft without writing account data", async () => {
    const ports = setup("{");
    await expect(hydrateDraft(ports)).resolves.toBe(false);
    expect(ports.report).toHaveBeenCalledWith(expect.any(Error));
    expect(ports.storage.removeItem).toHaveBeenCalledWith(DRAFT_KEY);
    expect(ports.createService).not.toHaveBeenCalled();
    expect(ports.setWeekly).not.toHaveBeenCalled();
  });

  it("reports a failed creation without throwing, writing hours or deleting the draft", async () => {
    const ports = setup();
    const error = new Error("Service creation failed");
    ports.createService.mockRejectedValue(error);
    await expect(hydrateDraft(ports)).resolves.toBe(false);
    expect(ports.report).toHaveBeenCalledWith(error);
    expect(ports.setWeekly).not.toHaveBeenCalled();
    expect(ports.storage.removeItem).not.toHaveBeenCalled();
  });

  it("keeps the original price and does not announce success if hours fail", async () => {
    const ports = setup(
      JSON.stringify({ ...draft, service: { ...draft.service, price: 8500 } }),
    );
    const error = new Error("Saving hours failed");
    ports.setWeekly.mockRejectedValue(error);
    await expect(hydrateDraft(ports)).resolves.toBe(false);
    expect(ports.createService).toHaveBeenCalledWith({
      ...draft.service,
      price: 8500,
    });
    expect(ports.report).toHaveBeenCalledWith(error);
    expect(ports.storage.removeItem).not.toHaveBeenCalled();
  });

  it("clears an incomplete checkpoint without attempting a partial import", async () => {
    const ports = setup(JSON.stringify({ version: 1, name: "Estudio Luz" }));
    await expect(hydrateDraft(ports)).resolves.toBe(false);
    expect(ports.storage.removeItem).toHaveBeenCalledWith(DRAFT_KEY);
    expect(ports.createService).not.toHaveBeenCalled();
    expect(ports.setWeekly).not.toHaveBeenCalled();
    expect(ports.report).not.toHaveBeenCalled();
  });

  it("does nothing when there is no draft", async () => {
    const ports = setup(null);
    await expect(hydrateDraft(ports)).resolves.toBe(false);
    expect(ports.createService).not.toHaveBeenCalled();
    expect(ports.setWeekly).not.toHaveBeenCalled();
    expect(ports.storage.removeItem).not.toHaveBeenCalled();
    expect(ports.report).not.toHaveBeenCalled();
  });
});
