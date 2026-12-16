import { useEffect, useState } from "react";

const SEEN_KEY = "copilot-spotlight-seen";

export function useCopilotSpotlight() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      setVisible(window.localStorage.getItem(SEEN_KEY) !== "1");
    } catch {
      // Don't interrupt the agenda if storage can't be read.
    }
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // The spotlight stays dismissed for this visit even if storage is full.
    }
  };

  return { visible, dismiss };
}
