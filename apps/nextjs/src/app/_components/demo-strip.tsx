import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";

const linkClass = "font-semibold underline underline-offset-2";

/**
 * The demo's banner. `public`: on `/demo`, the booking page. `panel`: in the
 * demo barber's agenda, where "Crear mi agenda" must leave the shared demo
 * session first (signing out), or sign-in would land back in the demo.
 */
export function DemoStrip(props: { where: "public" | "panel" }) {
  return (
    <div className="bg-foreground px-4 py-2 text-center text-xs text-background">
      {props.where === "public" ? (
        <>
          Página de demostración: nada de lo que reserves es real, y lo que
          escribas lo ven otros visitantes (no uses tu número).{" "}
          <Link href="/probar" className={linkClass}>
            Ver el panel del profesional
          </Link>{" "}
          ·{" "}
          <Link href="/sign-in" className={linkClass}>
            Crear mi agenda
          </Link>
        </>
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}
