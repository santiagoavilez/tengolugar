import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PushStatus } from "~/lib/use-push-notifications";
import { PushButton } from "../_components/push/push-button";

const setup = (status: PushStatus, isWorking = false) => {
  const props = { onEnable: vi.fn(), onOpenDetails: vi.fn() };
  render(<PushButton status={status} isWorking={isWorking} {...props} />);
  return props;
};

describe("push button", () => {
  it("turns notices on in one tap when they are off", () => {
    const props = setup("off");
    fireEvent.click(screen.getByRole("button", { name: "Activar avisos" }));
    expect(props.onEnable).toHaveBeenCalledOnce();
    expect(props.onOpenDetails).not.toHaveBeenCalled();
  });

  it("says it is working and blocks a second tap", () => {
    setup("off", true);
    expect(screen.getByRole("button", { name: "Activando…" })).toBeDisabled();
  });

  it("shows they are on and opens the details", () => {
    const props = setup("on");
    fireEvent.click(screen.getByRole("button", { name: "Avisos activados" }));
    expect(props.onOpenDetails).toHaveBeenCalledOnce();
    expect(props.onEnable).not.toHaveBeenCalled();
  });

  it.each<PushStatus>([
    "needs-install",
    "denied",
    "unsupported",
    "unavailable",
    "error",
  ])(
    "when they cannot be turned on here (%s), says they are off and opens the explanation",
    (status) => {
      const props = setup(status);
      fireEvent.click(
        screen.getByRole("button", { name: "Avisos desactivados" }),
      );
      expect(props.onOpenDetails).toHaveBeenCalledOnce();
      expect(props.onEnable).not.toHaveBeenCalled();
    },
  );

  it("after a failed enable, says they are off and opens the details with the error", () => {
    const props = { onEnable: vi.fn(), onOpenDetails: vi.fn() };
    render(<PushButton status="off" isWorking={false} failed {...props} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Avisos desactivados" }),
    );
    expect(props.onOpenDetails).toHaveBeenCalledOnce();
    expect(props.onEnable).not.toHaveBeenCalled();
  });

  it("shows no button while it is still checking", () => {
    setup("loading");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
