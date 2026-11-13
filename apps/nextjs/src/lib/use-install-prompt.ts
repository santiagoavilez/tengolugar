"use client";

import { useSyncExternalStore } from "react";

import { browserPushEnv } from "./push";

/** Chromium's install prompt event (not in the DOM typings). */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * - `installed`: running as the installed app, or just installed: nothing to offer.
 * - `prompt`: the browser handed over its install dialog; a tap opens it.
 * - `manual`: no dialog to open (iPhone, Firefox, or Chrome after a dismissal):
 *   point to the step-by-step guide instead.
 */
export type InstallState = "installed" | "prompt" | "manual";

let deferred: InstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// Captured at module load, not in an effect: Chrome fires the event early and
// once per page load, so a listener added after hydration can miss it.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // keep our button as the way in, not the mini-infobar
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    justInstalled = true;
    deferred = null;
    notify();
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const snapshot = (): InstallState => {
  if (justInstalled || browserPushEnv().standalone) return "installed";
  return deferred ? "prompt" : "manual";
};

/** Opens the browser's install dialog. The event works once, so it is spent either way. */
const install = async () => {
  const event = deferred;
  if (!event) return;
  deferred = null;
  await event.prompt();
  await event.userChoice; // "accepted" is reported by `appinstalled`
  notify();
};

export const useInstallPrompt = () => {
  // The server cannot know: render nothing until the browser answers.
  const state = useSyncExternalStore(subscribe, snapshot, () => "installed");
  return { state, install };
};
