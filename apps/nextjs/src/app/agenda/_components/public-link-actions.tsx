"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";

/** Copy the public link (this site's origin + slug) or open the page as a client sees it. */
export function PublicLinkActions(props: { slug: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/${props.slug}`,
      );
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          {state === "copied" ? <CheckIcon /> : <CopyIcon />}
          {state === "copied" ? "¡Link copiado!" : "Copiar link"}
        </Button>
        <Button asChild variant="outline" size="sm">
          <a href={`/${props.slug}`} target="_blank" rel="noreferrer">
            <ExternalLinkIcon />
            Ver mi página
          </a>
        </Button>
      </div>
      {state === "failed" && (
        <p role="alert" className="text-sm text-destructive">
          No pudimos copiarlo. Seleccionalo a mano.
        </p>
      )}
    </div>
  );
}
