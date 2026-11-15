import { DownloadIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

/** One piece of the share kit: what it is for, its preview and its download. */
export function ShareItem(props: {
  id: string;
  title: string;
  description: string;
  /** The route that draws the image; previewed and downloaded from the same URL. */
  src: string;
  alt: string;
  /** Tailwind aspect-ratio class of the image, so the page does not jump while it loads. */
  aspect: string;
  downloadLabel: string;
  downloadName: string;
}) {
  return (
    <section aria-labelledby={props.id} className="space-y-3">
      <h2 id={props.id} className="text-lg font-bold">
        {props.title}
      </h2>
      <p className="text-sm text-muted-foreground">{props.description}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- generated per barber by a route handler */}
      <img
        src={props.src}
        alt={props.alt}
        className={`${props.aspect} w-full rounded-2xl border bg-secondary`}
      />
      <Button asChild className="w-full">
        <a href={props.src} download={props.downloadName}>
          <DownloadIcon />
          {props.downloadLabel}
        </a>
      </Button>
    </section>
  );
}
