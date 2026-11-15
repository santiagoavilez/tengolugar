import { ShareItem } from "./share-item";

/** The barber's ready-made material to promote the booking link. */
export function ShareKit(props: { slug: string }) {
  return (
    <div className="space-y-10">
      <ShareItem
        id="share-status"
        title="Imagen para tus estados"
        description="Subila a tu estado de WhatsApp o a tu historia de Instagram para que tus clientes sepan dónde sacar turno."
        src="/agenda/compartir/estado"
        alt="Imagen para estados con tu link"
        aspect="aspect-[9/16]"
        downloadLabel="Descargar imagen"
        downloadName={`estado-${props.slug}.png`}
      />
      <ShareItem
        id="share-poster"
        title="Póster para tu local"
        description="Imprimilo y pegalo en el espejo o en la vidriera: tus clientes escanean el código y sacan turno desde el celular."
        src="/agenda/compartir/poster"
        alt="Póster con el código QR de tu link"
        aspect="aspect-[1240/1754]"
        downloadLabel="Descargar póster"
        downloadName={`poster-${props.slug}.png`}
      />
    </div>
  );
}
