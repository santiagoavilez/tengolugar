import type { Metadata } from "next";

import { PageContainer } from "../_components/page-hub/page-container";

export const metadata: Metadata = {
  title: "Mi página | Tengo Lugar",
};

export default function PublicPageSettingsPage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-6 px-5 pb-28 pt-6">
      <PageContainer />
    </main>
  );
}
