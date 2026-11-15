import Image from "next/image";

/** The loading state of a whole screen: the logo's symbol, pulsing in the middle. */
export function PageLoader() {
  return (
    <div
      role="status"
      aria-label="Cargando"
      className="flex min-h-[60vh] items-center justify-center"
    >
      <Image
        src="/brand/tengolugar-simbolo.svg"
        alt=""
        width={64}
        height={64}
        unoptimized
        className="animate-pulse"
      />
    </div>
  );
}
