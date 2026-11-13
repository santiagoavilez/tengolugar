"use client";

import Link from "next/link";
import { DownloadIcon } from "lucide-react";

import { useInstallPrompt } from "~/lib/use-install-prompt";

// Above the bottom tabs (h-16 plus the safe area) on the right edge.
const FLOATING =
  "fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * Floating "Instalar app" on every agenda screen until the app is installed,
 * so the barber never waits for the browser's own popup and can still install
 * after dismissing it. Where the browser has no dialog to open, it leads to
 * the step-by-step guide in Ayuda.
 */
export function InstallButton() {
  const { state, install } = useInstallPrompt();

  if (state === "installed") return null;

  const content = (
    <>
      <DownloadIcon aria-hidden className="size-4" />
      Instalar app
    </>
  );

  if (state === "prompt")
    return (
      <button type="button" onClick={() => void install()} className={FLOATING}>
        {content}
      </button>
    );

  return (
    <Link href="/agenda/ayuda#help-install" className={FLOATING}>
      {content}
    </Link>
  );
}
