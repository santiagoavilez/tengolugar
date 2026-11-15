import Link from "next/link";

import { Button } from "@acme/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@acme/ui/card";

import { PublicLinkActions } from "../public-link-actions";

export function HelpContent(props: { slug: string; publicLink: string }) {
  return (
    <div className="flex flex-col gap-6">
      <Card role="region" aria-labelledby="help-share">
        <CardHeader>
          <CardTitle>
            <h2 id="help-share">Compartir tu link</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="break-all font-semibold">{props.publicLink}</p>
          <PublicLinkActions slug={props.slug} />
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            <li>Copiá tu link para que te puedan reservar.</li>
            <li>Pegalo en tu estado de WhatsApp o en la bio de Instagram.</li>
            <li>Mandalo a tus clientes para que elijan su turno.</li>
          </ol>
          <p className="text-sm">
            También tenés una imagen lista para tus estados y un póster con
            código QR para imprimir y pegar en tu local.
          </p>
          <Button asChild variant="outline" className="self-start">
            <Link href="/agenda/compartir">Ver imagen y póster</Link>
          </Button>
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="help-notices">
        <CardHeader>
          <CardTitle>
            <h2 id="help-notices">Activar avisos</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm">
            Recibí avisos de turnos nuevos y cancelados en tu celular.
          </p>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
            <li>
              En iPhone, instalá la app primero siguiendo los pasos de abajo.
            </li>
            <li>
              Entrá a notificaciones, activá los avisos y aceptá el permiso.
            </li>
          </ol>
          <Button asChild variant="outline" className="self-start">
            <Link href="/agenda/notificaciones">Ir a notificaciones</Link>
          </Button>
        </CardContent>
      </Card>

      <Card role="region" aria-labelledby="help-install">
        <CardHeader>
          <CardTitle>
            <h2 id="help-install">Instalar la app</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          <p>
            En Android o en la computadora, tocá el botón “Instalar app” de
            abajo a la derecha. Si no se abre, seguí estos pasos.
          </p>
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Android / Chrome</h3>
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              <li>Abrí tu agenda en Chrome.</li>
              <li>
                Tocá el menú ⋮ y elegí “Agregar a pantalla principal” o
                “Instalar app”. Confirmá la instalación.
              </li>
            </ol>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">iPhone / Safari</h3>
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              <li>Abrí tu agenda en Safari.</li>
              <li>Tocá “Compartir”, después “Agregar a inicio” y confirmá.</li>
            </ol>
          </div>
          <p>Después, abrí la app desde el ícono de tu pantalla de inicio.</p>
        </CardContent>
      </Card>
    </div>
  );
}
