import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The install prompt is captured at module load, so each test gets a fresh module.
const load = async () => {
  const { InstallButton } =
    await import("../_components/install/install-button");
  return InstallButton;
};

const installEvent = (outcome: "accepted" | "dismissed") => {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  return Object.assign(event, {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  });
};

const standalone = (matches: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches }));

beforeEach(() => {
  vi.resetModules();
  standalone(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("install button", () => {
  it("without the browser's prompt, links to the install guide", async () => {
    const InstallButton = await load();
    render(<InstallButton />);
    expect(screen.getByRole("link", { name: "Instalar app" })).toHaveAttribute(
      "href",
      "/agenda/ayuda#help-install",
    );
  });

  it("keeps the browser's prompt for itself and opens it on tap", async () => {
    const InstallButton = await load();
    render(<InstallButton />);
    const event = installEvent("accepted");
    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Instalar app" }));
      await event.userChoice;
    });
    expect(event.prompt).toHaveBeenCalledOnce();
  });

  it("after the prompt is dismissed, still offers the install guide", async () => {
    const InstallButton = await load();
    render(<InstallButton />);
    const event = installEvent("dismissed");
    act(() => {
      window.dispatchEvent(event);
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Instalar app" }));
      await event.userChoice;
    });

    expect(screen.getByRole("link", { name: "Instalar app" })).toBeVisible();
  });

  it("hides once the app is installed", async () => {
    const InstallButton = await load();
    render(<InstallButton />);
    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(screen.queryByText("Instalar app")).toBeNull();
  });

  it("shows nothing inside the installed app", async () => {
    standalone(true);
    const InstallButton = await load();
    render(<InstallButton />);
    expect(screen.queryByText("Instalar app")).toBeNull();
  });
});
