import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  document.head
    .querySelectorAll("script[data-barber-maps]")
    .forEach((node) => node.remove());
  delete window.__barberMapsReady;
});

describe("loadGoogleMaps", () => {
  it("shares one script and resolves only when Google calls its ready callback", async () => {
    const { loadGoogleMaps } = await import("../google-maps");
    const first = loadGoogleMaps("test-key");
    expect(loadGoogleMaps("test-key")).toBe(first);
    const scripts = document.head.querySelectorAll("script[data-barber-maps]");
    expect(scripts).toHaveLength(1);
    const src = new URL((scripts[0] as HTMLScriptElement).src);
    expect(src.searchParams.get("loading")).toBe("async");
    expect(src.searchParams.has("libraries")).toBe(false);
    const maps = { importLibrary: vi.fn() };
    vi.stubGlobal("google", { maps });
    window.__barberMapsReady?.();
    await expect(first).resolves.toBe(maps);
  });
  it("rejects network failures without starting repeated scripts", async () => {
    const { loadGoogleMaps } = await import("../google-maps");
    const pending = loadGoogleMaps("test-key");
    const result = expect(pending).rejects.toThrow("could not load");
    document.head
      .querySelector("script[data-barber-maps]")
      ?.dispatchEvent(new Event("error"));
    await result;
    expect(document.head.querySelector("script[data-barber-maps]")).toBeNull();
    expect(loadGoogleMaps("test-key")).toBe(pending);
  });

  it("times out instead of leaving consumers loading forever", async () => {
    vi.useFakeTimers();
    const { loadGoogleMaps } = await import("../google-maps");
    const pending = loadGoogleMaps("test-key");
    const result = expect(pending).rejects.toThrow("could not load");
    await vi.advanceTimersByTimeAsync(15000);
    await result;
    expect(window.__barberMapsReady).toBeUndefined();
  });

  it("validates configuration and reuses an already-ready API", async () => {
    const { loadGoogleMaps } = await import("../google-maps");
    await expect(loadGoogleMaps(" ")).rejects.toThrow("Missing");
    const maps = { importLibrary: vi.fn() };
    vi.stubGlobal("google", { maps });
    await expect(loadGoogleMaps("test-key")).resolves.toBe(maps);
    expect(document.head.querySelector("script[data-barber-maps]")).toBeNull();
  });
});
