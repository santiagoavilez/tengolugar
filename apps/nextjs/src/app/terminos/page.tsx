import type { Metadata } from "next";

import { SITE } from "~/lib/site";
import { ContactEmail, LegalPage } from "../_components/legal-page";

export const metadata: Metadata = {
  title: `Términos y condiciones · ${SITE.name}`,
};

export default function TermsPage() {
  return (
    <LegalPage title="Términos y condiciones">
      <p>
        Estos términos rigen el uso de {SITE.name}, un servicio que presta{" "}
        {SITE.owner} para que barberos y otros profesionales independientes
        reciban reservas de turnos. Al crear una cuenta o reservar un turno,
        aceptás estos términos.
      </p>

      <h2>El servicio</h2>
      <p>
        El profesional publica sus servicios, precios y horarios en un link
        propio. Sus clientes reservan desde ese link con su nombre y teléfono,
        sin crear una cuenta, y pueden cancelar desde el link de su reserva.
      </p>

      <h2>Cuentas de profesionales</h2>
      <ul>
        <li>Para crear una cuenta hay que ingresar con Google.</li>
        <li>
          Sos responsable de que tus datos, precios y horarios sean correctos y
          de lo que publicás en tu perfil.
        </li>
        <li>
          Los datos de tus clientes son para atender sus turnos. No los uses
          para otra cosa sin su consentimiento.
        </li>
      </ul>

      <h2>Turnos y pagos</h2>
      <p>
        Cada turno es un acuerdo entre el profesional y su cliente. {SITE.name}{" "}
        no cobra ni procesa pagos entre ellos, no fija precios y no interviene
        en devoluciones. La política de cancelación la define cada profesional.
      </p>

      <h2>Uso aceptable</h2>
      <p>
        No está permitido reservar turnos falsos, usar datos de otra persona,
        intentar acceder a cuentas ajenas ni sobrecargar el servicio. Podemos
        suspender cuentas o bloquear reservas que no cumplan estas reglas.
      </p>

      <h2>Disponibilidad y responsabilidad</h2>
      <p>
        Hacemos lo posible para que el servicio funcione sin cortes, pero no
        podemos garantizarlo. Los avisos al celular dependen del navegador y del
        dispositivo, y pueden demorarse o no llegar. {SITE.name} no se
        responsabiliza por turnos perdidos, ausencias ni por la relación entre
        el profesional y sus clientes.
      </p>

      <h2>Baja de la cuenta</h2>
      <p>
        Podés pedir que eliminemos tu cuenta y tus datos escribiendo a{" "}
        <ContactEmail />.
      </p>

      <h2>Cambios</h2>
      <p>
        Si cambiamos estos términos, publicamos la versión nueva en esta página
        con su fecha. Seguir usando el servicio implica aceptarla.
      </p>

      <h2>Ley aplicable y contacto</h2>
      <p>
        Estos términos se rigen por las leyes de la República Argentina. Para
        cualquier consulta, escribinos a <ContactEmail />.
      </p>
    </LegalPage>
  );
}
