"use client";

import { useEffect, useState } from "react";

export function useDeploymentUpdate(currentVersion: string | undefined) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!currentVersion) return;
    const controller = new AbortController();
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/version", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (
          !controller.signal.aborted &&
          data !== null &&
          typeof data === "object" &&
          "v" in data &&
          typeof data.v === "string" &&
          data.v.length > 0 &&
          data.v !== currentVersion
        )
          setAvailable(true);
      } catch {
        // Offline, failed or aborted checks must never interrupt the agenda.
      }
    };
    const onVisible = () => {
      void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, 300_000);
    void check();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [currentVersion]);

  return available;
}
