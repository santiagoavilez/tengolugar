import { photoUrl } from "~/lib/cloudinary";

/** "Trabajos": the barber's photos in a horizontal, snapping strip. */
export function GalleryStrip(props: {
  name: string;
  photos: readonly string[];
  cloudName?: string;
}) {
  const { cloudName } = props;
  if (props.photos.length === 0 || !cloudName) return null;

  return (
    <section aria-labelledby="gallery-title" className="space-y-2">
      <h2 id="gallery-title" className="text-lg font-bold">
        Trabajos
      </h2>
      <ul className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2">
        {props.photos.map((publicId, i) => (
          <li key={publicId} className="shrink-0 snap-start">
            {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL */}
            <img
              src={photoUrl({ cloudName, publicId, size: 350 })}
              alt={`Trabajo de ${props.name} ${i + 1}`}
              loading="lazy"
              className="h-[175px] w-[140px] rounded-xl object-cover"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
