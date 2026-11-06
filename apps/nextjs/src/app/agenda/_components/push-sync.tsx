"use client";

import { usePushResync } from "~/lib/use-push-notifications";

/** Keeps this device's push subscription known to the API (renders nothing). */
export function PushSync() {
  usePushResync();
  return null;
}
