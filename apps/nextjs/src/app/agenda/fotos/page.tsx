import type { Metadata } from "next";

import { GalleryContainer } from "../_components/gallery/gallery-container";

export const metadata: Metadata = {
  title: "Fotos | Tengo Lugar",
};

export default function PhotosPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <GalleryContainer />
    </main>
  );
}
