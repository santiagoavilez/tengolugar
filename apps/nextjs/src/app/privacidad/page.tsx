import type { Metadata } from "next";

import { SITE } from "~/lib/site";
import { ContactEmail, LegalPage } from "../_components/legal-page";

export const metadata: Metadata = {
  title: `Política de privacidad · ${SITE.name}`,
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Política de privacidad">
      <h2>Responsable y contacto</h2>
      <p>
        {SITE.owner} es responsable de los datos de las cuentas de
        profesionales. En el caso de los datos de los clientes (nombre,
        teléfono, turnos), el responsable es cada profesional, y {SITE.name} los
        trata por cuenta de él, solo para prestar el servicio.
      </p>
      <p>
        Podés escribir a <ContactEmail /> para cualquier consulta sobre tus
        datos.
      </p>

      <h2>Qué datos guardamos</h2>
      <ul>
        <li>
          De los profesionales: nombre y email de su cuenta de Google, foto,
          WhatsApp, nombre y dirección del lugar donde atienden, presentación,
          servicios, precios y horarios.
        </li>
        <li>
          De los clientes: nombre y teléfono, los turnos que reservan, si
          asistieron o no, y sus pedidos en la lista de espera.
        </li>
        <li>
          Si activás los avisos en el celular: la suscripción de tu navegador
          para recibirlos.
        </li>
      </ul>

      <h2>Para qué los usamos</h2>
      <p>
        Para que el profesional reciba y gestione sus turnos, para mostrar su
        página pública y para avisar de reservas, cancelaciones, recordatorios y
        lugares libres. No vendemos datos ni los usamos para publicidad.
      </p>

      <h2>Quién los ve</h2>
      <ul>
        <li>
          La página pública del profesional muestra su nombre, foto,
          presentación, servicios, precios, horarios libres, WhatsApp y
          dirección.
        </li>
        <li>
          Cada profesional ve solamente los datos de sus propios clientes.
        </li>
      </ul>

      <h2>Seguridad</h2>
      <p>
        El acceso a los datos está restringido: cada profesional ve solo los de
        sus clientes. Las conexiones van cifradas y usamos proveedores con
        estándares de seguridad reconocidos.
      </p>

      <h2>Proveedores</h2>
      <p>
        Usamos estos proveedores para operar el servicio. Algunos guardan o
        procesan datos fuera de la Argentina.
      </p>
      <ul>
        <li>
          Clerk: inicio de sesión de los profesionales (nombre, email y foto de
          la cuenta de Google). Usa Cloudflare para frenar accesos automáticos.
        </li>
        <li>Vercel: alojamiento de la aplicación.</li>
        <li>Supabase: base de datos donde se guardan los datos.</li>
        <li>Cloudinary: fotos de perfil y de trabajos de los profesionales.</li>
        <li>
          Meta (WhatsApp): recibe el nombre y el teléfono del cliente para
          enviarle el código de verificación y los recordatorios de sus turnos.
        </li>
        <li>
          Google Maps: muestra el mapa del lugar en la página del profesional.
          Google recibe la dirección del lugar y los datos técnicos del
          navegador de quien la visita.
        </li>
        <li>
          Sentry: registro de errores de la aplicación. No le enviamos nombres
          ni teléfonos de clientes.
        </li>
        <li>
          OpenAI: procesa lo que el profesional escribe en el asistente de
          agenda, incluidos los nombres de sus clientes, para entender el pedido
          y proponer turnos. Guardamos esas consultas al asistente durante 30
          días para mejorarlo. Antes de guardarlas reemplazamos los teléfonos,
          los emails y los nombres de los clientes, salvo un nombre que también
          sea una palabra común de la agenda (por ejemplo, un día de la semana).
        </li>
        <li>
          Servicios de notificaciones de los navegadores (Google, Apple, Mozilla
          y Microsoft): entregan los avisos en el celular.
        </li>
      </ul>

      <h2>Cookies y datos en tu navegador</h2>
      <p>
        Usamos solo las cookies necesarias para el inicio de sesión. Cuando
        reservás, tu navegador guarda el link de tus turnos para mostrártelos en
        la página del profesional. No usamos cookies de publicidad.
      </p>

      <h2>Cuánto tiempo los guardamos</h2>
      <p>
        Mientras la cuenta del profesional esté activa. Si pide la baja,
        eliminamos su cuenta y los datos de sus clientes. Las consultas al
        asistente se borran a los 30 días.
      </p>

      <h2>Tus derechos</h2>
      <p>
        Podés pedir acceder a tus datos, corregirlos o eliminarlos escribiendo a{" "}
        <ContactEmail />. El titular de los datos personales tiene la facultad
        de ejercer el derecho de acceso a los mismos en forma gratuita a
        intervalos no inferiores a seis meses, salvo que se acredite un interés
        legítimo al efecto conforme lo establecido en el artículo 14, inciso 3
        de la Ley N° 25.326.
      </p>
      <p>
        La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano
        de Control de la Ley N° 25.326, tiene la atribución de atender las
        denuncias y reclamos que interpongan quienes resulten afectados en sus
        derechos por incumplimiento de las normas vigentes en materia de
        protección de datos personales.
      </p>

      <h2>Cambios</h2>
      <p>
        Si cambiamos esta política, publicamos la versión nueva en esta página
        con su fecha.
      </p>
    </LegalPage>
  );
}
