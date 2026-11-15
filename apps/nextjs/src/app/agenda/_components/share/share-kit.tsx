import { DownloadIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

const POSTER = "/agenda/compartir/poster";

/** The poster preview and its download. */
export function ShareKit(props: { slug: string }) {
  return (
    <section aria-labelledby="share-poster" className="space-y-3">
      <h2 id="share-poster" className="text-lg font-bold">
        Póster para tu local
      </h2>
      <p className="text-sm text-muted-foreground">
        Imprimilo y pegalo en el espejo o en la vidriera: tus clientes escanean
        el código y sacan turno desde el celular.
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element -- generated per barber by a route handler */}
      <img
        src={POSTER}
        alt="Póster con el código QR de tu link"
        className="aspect-[1240/1754] w-full rounded-2xl border bg-secondary"
      />
      <Button asChild className="w-full">
        <a href={POSTER} download={`poster-${props.slug}.png`}>
          <DownloadIcon />
          Descargar póster
        </a>
      </Button>
    </section>
  );
}
