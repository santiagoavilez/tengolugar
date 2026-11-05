import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useMultiStepForm } from "../use-multi-step-form";

const steps = [
  { id: "one", fields: ["a", "b"] },
  { id: "two", fields: ["c"] },
  { id: "three", fields: ["d"] },
] as const;

const setup = (valid = true) => {
  const validate = vi.fn().mockResolvedValue(valid);
  const view = renderHook(() => useMultiStepForm({ steps, validate }));
  return { ...view, validate };
};

describe("useMultiStepForm", () => {
  it("starts on the first step", () => {
    const { result } = setup();

    expect(result.current.index).toBe(0);
    expect(result.current.step.id).toBe("one");
    expect(result.current.isFirst).toBe(true);
    expect(result.current.isLast).toBe(false);
    expect(result.current.count).toBe(3);
  });

  it("validates only the current step's fields before advancing", async () => {
    const { result, validate } = setup();

    await act(() => result.current.next());
    expect(validate).toHaveBeenLastCalledWith(["a", "b"]);
    expect(result.current.step.id).toBe("two");

    await act(() => result.current.next());
    expect(validate).toHaveBeenLastCalledWith(["c"]);
    expect(result.current.isLast).toBe(true);
  });

  it("stays on the step when validation fails", async () => {
    const { result } = setup(false);

    let advanced = true;
    await act(async () => {
      advanced = await result.current.next();
    });

    expect(advanced).toBe(false);
    expect(result.current.index).toBe(0);
  });

  it("does not go past the last step nor before the first", async () => {
    const { result } = setup();
    act(() => result.current.back());
    expect(result.current.index).toBe(0);

    await act(() => result.current.next());
    await act(() => result.current.next());
    await act(() => result.current.next());

    expect(result.current.index).toBe(2);
  });

  it("goes back without validating", async () => {
    const { result, validate } = setup();
    await act(() => result.current.next());
    validate.mockClear();

    act(() => result.current.back());

    expect(result.current.index).toBe(0);
    expect(validate).not.toHaveBeenCalled();
  });

  it("jumps to the step that owns a field", async () => {
    const { result } = setup();
    await act(() => result.current.next());

    act(() => result.current.goToField("b"));

    expect(result.current.step.id).toBe("one");
  });
});
