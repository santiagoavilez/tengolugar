"use client";

import { useEffect, useState } from "react";

const POLL_MS = 300_000;
const TIMEOUT_MS = 10_000;

const isNewVersion = (data: unknown, currentVersion: string) =>
  data !== null &&
  typeof data === "object" &&
  "v" in data &&
  typeof data.v === "string" &&
  data.v.length > 0 &&
  data.v !== currentVersion;

export function useDeploymentUpdate(currentVersion: string | undefined) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!currentVersion) return;
    // One check at a time: a hung request on a poor connection never piles up.
    let pending: AbortController | undefined;
    const stop = () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    const check = async () => {
      if (pending || document.visibilityState !== "visible") return;
      const request = new AbortController();
      pending = request;
      const timeout = window.setTimeout(() => request.abort(), TIMEOUT_MS);
      try {
        const response = await fetch("/api/version", {
          cache: "no-store",
          signal: request.signal,
        });
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (request.signal.aborted || !isNewVersion(data, currentVersion))
          return;
        setAvailable(true);
        // The banner cannot go away, so further checks are wasted traffic.
        stop();
      } catch {
        // Offline, failed or aborted checks must never interrupt the agenda.
      } finally {
        window.clearTimeout(timeout);
        pending = undefined;
      }
    };
    const onVisible = () => {
      void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, POLL_MS);
    void check();
    return () => {
      pending?.abort();
      stop();
    };
  }, [currentVersion]);

  return available;
}
