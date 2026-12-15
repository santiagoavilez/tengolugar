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
        {SITE.owner} para que profesionales independientes reciban reservas de
        turnos. Al crear una cuenta o reservar un turno, aceptás estos términos.
      </p>

      <h2>El servicio</h2>
      <p>
        El profesional publica sus servicios, precios y horarios en un link
        propio. Sus clientes reservan desde ese link con su nombre y teléfono,
        sin crear una cuenta, y pueden cancelar desde el link de su reserva.
      </p>

      <h2>Requisitos para registrarse</h2>
      <p>
        Para crear una cuenta de profesional tenés que ser mayor de 18 años. Al
        registrarte declarás que lo sos y que los datos que cargás son reales.
        Si detectamos una cuenta que no cumple este requisito, podemos darla de
        baja.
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
        no cobra ni procesa pagos entre el profesional y su cliente, no fija
        precios y no interviene en devoluciones. La política de cancelación la
        define cada profesional.
      </p>

      <h2>Plan y pagos del profesional</h2>
      <p>
        {SITE.name} tiene un plan Free sin costo y dos planes pagos para
        profesionales: Básico, de ${SITE.prices.basico} por mes, y Pro, de $
        {SITE.prices.pro} por mes, que se pagan por transferencia o en efectivo.
        Si un pago se atrasa más de 10 días, la cuenta pasa al plan Free hasta
        que se regularice. Podemos actualizar el precio avisándote con al menos
        30 días de anticipación por WhatsApp o mail.
      </p>

      <h2>Avisos a clientes</h2>
      <p>
        Al usar {SITE.name}, el profesional nos autoriza a enviar a sus
        clientes, en su nombre, confirmaciones, recordatorios, cancelaciones y
        avisos de lugares libres por WhatsApp y por notificaciones del
        navegador.
      </p>

      <h2>Asistente de agenda</h2>
      <p>
        El asistente de agenda usa inteligencia artificial (OpenAI) para
        entender lo que escribís y proponer turnos o registrar los que ya
        hiciste. Puede equivocarse: revisá cada propuesta antes de confirmarla.
        Nada se guarda sin tu confirmación.
      </p>

      <h2>Contenido que publica el profesional</h2>
      <p>
        El profesional garantiza que tiene derecho a usar las fotos, textos y
        demás contenido que sube, y nos permite mostrarlo en su página pública
        mientras la cuenta esté activa. Podemos quitar contenido ilegal,
        ofensivo o engañoso.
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
      <p>
        En la medida permitida por la ley, la responsabilidad total de{" "}
        {SITE.name} frente a un profesional se limita al monto que haya pagado
        en los últimos 3 meses.
      </p>

      <h2>Baja de la cuenta</h2>
      <p>
        Podés pedir que eliminemos tu cuenta y tus datos escribiendo a{" "}
        <ContactEmail />.
      </p>

      <h2>Cambios</h2>
      <p>
        Publicamos los cambios en esta página con su fecha. Si un cambio es
        importante (por ejemplo, de precio o de condiciones del servicio), te
        avisamos antes por WhatsApp o mail. Si seguís usando el servicio después
        de ese aviso, se entiende que aceptás los cambios.
      </p>

      <h2>Ley aplicable y contacto</h2>
      <p>El servicio lo presta {SITE.owner}.</p>
      {/* TODO(legal): add the ARCA "Data Fiscal" QR (form F.960) here; it shows the CUIT and fiscal address. Its image host must be allowed in the CSP (lib/security-headers.ts). */}
      <p>
        Estos términos se rigen por las leyes de la República Argentina. Para
        cualquier consulta, escribinos a <ContactEmail />.
      </p>
    </LegalPage>
  );
}
