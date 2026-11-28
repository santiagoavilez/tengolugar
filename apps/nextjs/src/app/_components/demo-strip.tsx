import Link from "next/link";
import { SignedIn, SignedOut, SignOutButton } from "@clerk/nextjs";
import { ArrowLeftIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

import { CreateAgenda, TRIAL_HREF } from "./landing/create-agenda";

export const DEMO_SECTION_HREF = "/#demo";

const ctaClass = "h-11 w-auto px-3 text-sm";
const linkClass = "font-semibold underline underline-offset-2";
const noticeClass =
  "bg-foreground px-4 py-2 text-center text-xs text-background";

/** Demo navigation and the disclosure about shared bookings. */
export function DemoStrip(props: {
  where: "public" | "entry" | "reservation" | "panel";
}) {
  if (props.where === "panel")
    return (
      <div data-demo-strip className={noticeClass}>
        Estás en el panel de demostración: tocá lo que quieras, los datos se
        reinician todas las noches.{" "}
        <Link href="/demo" className={linkClass}>
          Ver su página de reservas
        </Link>{" "}
        ·{" "}
        <SignOutButton redirectUrl="/sign-in">
          <button type="button" className={linkClass}>
            Crear mi agenda
          </button>
        </SignOutButton>
      </div>
    );

  return (
    <>
      {props.where !== "reservation" && (
        <nav
          aria-label="Demo"
          data-demo-strip
          className="sticky top-0 z-30 border-b bg-background px-4 py-2"
        >
          <p className="text-center text-xs leading-4 text-muted-foreground">
            Estás viendo una demo
          </p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <Button asChild variant="ghost" className="h-11 shrink-0 px-2">
              <Link href={DEMO_SECTION_HREF}>
                <ArrowLeftIcon aria-hidden />
                Volver
              </Link>
            </Button>
            <SignedOut>
              <CreateAgenda className={ctaClass} />
            </SignedOut>
            {/* An open (demo) session would make sign-in land back in the demo. */}
            <SignedIn>
              <SignOutButton redirectUrl={TRIAL_HREF}>
                <Button size="lg" className={ctaClass}>
                  Crear mi agenda gratis
                </Button>
              </SignOutButton>
            </SignedIn>
          </div>
        </nav>
      )}
      {props.where !== "entry" && (
        <p data-demo-strip className={noticeClass}>
          Página de demostración: nada de lo que reserves es real, y lo que
          escribas lo ven otros visitantes (no uses tu número).{" "}
          <Link href="/probar" className={linkClass}>
            Ver el panel del profesional
          </Link>
        </p>
      )}
    </>
  );
}
