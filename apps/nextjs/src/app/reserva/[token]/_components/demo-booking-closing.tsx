import Link from "next/link";

import { Button } from "@acme/ui/button";

import { DEMO_SECTION_HREF } from "~/app/_components/demo-strip";
import { CreateAgenda } from "~/app/_components/landing/create-agenda";

export function DemoBookingClosing() {
  return (
    <section className="mb-6 rounded-2xl border bg-secondary p-4 text-center">
      <h1 className="text-xl font-extrabold tracking-tight">
        Así lo vive tu clienta. ¿Armás la tuya?
      </h1>
      <div className="mt-4 flex flex-col items-center gap-1">
        <CreateAgenda />
        <Button asChild variant="link" className="h-11">
          <Link href={DEMO_SECTION_HREF}>Volver al inicio</Link>
        </Button>
      </div>
    </section>
  );
}
