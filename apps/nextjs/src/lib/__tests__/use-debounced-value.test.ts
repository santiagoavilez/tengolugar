import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDebouncedValue } from "../use-debounced-value";

describe("useDebouncedValue", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("returns the initial value right away", () => {
    const { result } = renderHook(() => useDebouncedValue("a", 400));
    expect(result.current).toBe("a");
  });

  it("only publishes the last value after the quiet period", async () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 400),
      { initialProps: { value: "a" } },
    );

    rerender({ value: "ab" });
    await act(() => vi.advanceTimersByTimeAsync(300));
    rerender({ value: "abc" });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(result.current).toBe("a");

    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(result.current).toBe("abc");
  });
});
