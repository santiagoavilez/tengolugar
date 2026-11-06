"use client";

import { usePushNotifications } from "~/lib/use-push-notifications";
import { PushSettings } from "./push-settings";

export function PushSettingsContainer() {
  const push = usePushNotifications();
  return (
    <PushSettings
      status={push.status}
      isWorking={push.isWorking}
      error={push.error}
      onEnable={() => void push.enable()}
      onDisable={() => void push.disable()}
      onRetry={push.retry}
    />
  );
}
