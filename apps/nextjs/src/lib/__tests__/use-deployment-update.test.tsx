import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDeploymentUpdate } from "../use-deployment-update";

const fetchVersion = vi.fn();
const answer = (v: unknown) => ({
  ok: true,
  json: () => Promise.resolve({ v }),
});

describe("useDeploymentUpdate", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchVersion);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    fetchVersion.mockReset().mockResolvedValue(answer("dpl_new"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("detects a different deployment on opening, without cached responses", async () => {
    const { result } = renderHook(() => useDeploymentUpdate("dpl_current"));
    await act(() => Promise.resolve());
    expect(result.current).toBe(true);
    expect(fetchVersion).toHaveBeenCalledWith("/api/version", {
      cache: "no-store",
      signal: expect.any(AbortSignal),
    });
  });

  it("checks every five minutes while visible and immediately after returning", async () => {
    fetchVersion.mockResolvedValue(answer("dpl_current"));
    const visibility = vi.spyOn(document, "visibilityState", "get");
    const { result } = renderHook(() => useDeploymentUpdate("dpl_current"));
    await act(() => Promise.resolve());
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(fetchVersion).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue("hidden");
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(fetchVersion).toHaveBeenCalledTimes(2);
    fetchVersion.mockResolvedValue(answer("dpl_older"));
    visibility.mockReturnValue("visible");
    await act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      return Promise.resolve();
    });
    expect(result.current).toBe(true);
    expect(fetchVersion).toHaveBeenCalledTimes(3);
  });

  it.each(["dpl_current", undefined, null, "", 123])(
    "ignores unchanged or missing server version %s",
    async (version) => {
      fetchVersion.mockResolvedValue(answer(version));
      const { result } = renderHook(() => useDeploymentUpdate("dpl_current"));
      await act(() => Promise.resolve());
      expect(result.current).toBe(false);
    },
  );

  it("does not poll when the client build has no deployment ID", async () => {
    renderHook(() => useDeploymentUpdate(undefined));
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(fetchVersion).not.toHaveBeenCalled();
  });

  it("waits until visible when opened in the background", async () => {
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    renderHook(() => useDeploymentUpdate("dpl_current"));
    expect(fetchVersion).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    await act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      return Promise.resolve();
    });
    expect(fetchVersion).toHaveBeenCalledOnce();
  });

  it("stops polling and foreground checks once an update is found", async () => {
    const { result } = renderHook(() => useDeploymentUpdate("dpl_current"));
    await act(() => Promise.resolve());
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(result.current).toBe(true);
    expect(fetchVersion).toHaveBeenCalledOnce();
  });

  it("skips checks while one is pending and gives up on it after ten seconds", async () => {
    fetchVersion.mockImplementationOnce(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          init.signal.addEventListener("abort", () =>
            reject(new Error("aborted")),
          ),
        ),
    );
    const { result } = renderHook(() => useDeploymentUpdate("dpl_current"));
    const signal = fetchVersion.mock.calls[0]?.[1].signal as AbortSignal;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchVersion).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(signal.aborted).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(290_000));
    expect(fetchVersion).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(true);
  });

  it.each([
    () => Promise.reject(new Error("offline")),
    () =>
      Promise.resolve({
        ok: false,
        json: () => Promise.resolve({ v: "dpl_new" }),
      }),
    () => Promise.resolve({ ok: true, json: () => Promise.resolve(null) }),
    () =>
      Promise.resolve({
        ok: true,
        json: () => Promise.reject(new SyntaxError()),
      }),
  ])(
    "ignores failures and invalid responses, then retries normally",
    async (failure) => {
      fetchVersion.mockImplementationOnce(failure);
      const { result } = renderHook(() => useDeploymentUpdate("dpl_current"));
      await act(() => Promise.resolve());
      expect(result.current).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(300_000));
      expect(result.current).toBe(true);
    },
  );

  it("aborts pending requests and removes polling and foreground checks on unmount", async () => {
    fetchVersion.mockReturnValue(new Promise(() => undefined));
    const { unmount } = renderHook(() => useDeploymentUpdate("dpl_current"));
    const signal = fetchVersion.mock.calls[0]?.[1].signal as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchVersion).toHaveBeenCalledTimes(1);
  });
});
