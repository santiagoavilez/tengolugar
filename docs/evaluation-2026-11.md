# App de turnos para barberías: evaluación y plan

> Nota (2026-11-04): el modelo de datos de la sección 5 (tenant = organización de Clerk) fue reemplazado por cuentas `individual` y `shop`. Ver [ADR 0003](adr/0003-accounts-individual-and-shop.md). Este documento se conserva como estaba.
>
> Nota (2026-11-10): el MVP es para barberos independientes que alquilan silla; el dueño de la barbería no está interesado todavía. Ver [ADR 0006](adr/0006-mvp-for-independent-barbers.md).

Evaluación de Fulbbo como base para una app nueva de turnos, independiente de Fulbbo, y plan de implementación.
Fecha: 2 de noviembre de 2026.

## 1. Veredicto

- **Facilidad: 6/10.** La infraestructura casi toda se puede reusar: Clerk con organizaciones, Cloudinary, QStash, PWA, CI y el patrón de módulos. El dominio no: toda la reserva de Fulbbo está escrita para turnos de exactamente 60 minutos que empiezan en punto, y eso está forzado también en la base de datos.
- **Base recomendada: copiar Fulbbo por lista blanca.** Es un repo nuevo al que se llevan solo el esqueleto (tooling, CI, Clerk, tRPC, PWA y Cloudinary), y los módulos del dominio se escriben de cero. No conviene hacer un fork de Fulbbo y después borrar lo de canchas.
- **Por qué:** se conservan versiones que ya funcionan juntas y no se pierden horas migrando. Borrar lo de canchas de un fork sería más caro que no copiarlo: son 17 módulos y `reservation.service.ts` solo ya tiene 2213 líneas.

**Plazo:** con unas 20 horas por semana, la versión 1 completa lleva unas 3 semanas y el recorte, unas 2 (ver sección 6).

## 2. Inventario del stack

| Pieza | Versión |
|---|---|
| Next.js | 15.5.12 |
| React | 19.2.1 |
| tRPC | 11.1.1 |
| Turborepo | 2.5.2 (pnpm 10.6.3, Node 22 o más nuevo) |
| ORM | Drizzle 0.43, sobre Postgres |
| Clerk | `@clerk/nextjs` ^6.19, `@clerk/backend` ^1.33 |
| Zod | 3.24.3 |
| Base de datos | Supabase (según `.env.example`) |
| Hosting | Vercel, con 9 crons en `apps/nextjs/vercel.json` |

**Estructura:** `apps/` tiene `nextjs` y `expo` (Expo no hace falta). `packages/` tiene `api`, `db`, `ui` y `validators`. `packages/auth` no existe, aunque el `CLAUDE.md` lo menciona.

**Servicios externos integrados:**

- **Cloudinary:** el comprobante se guarda por su `public_id`, nunca por la URL. Se entrega privado y se purga a los 30 días con el cron `prune-deposit-proofs`. Está en `packages/api/src/lib/deposit-proof-url.ts` y se reusa tal cual.
- **Upstash Redis:** caché y control de cuota de discovery, y sesiones del bot.
- **Upstash QStash:** ya hay mensajes programados con `publishJSON({ notBefore })` en `modules/complex-review/adapters/qstash-review-reminder.adapter.ts`, y verificación de firma en `lib/qstash-signature.ts`. Sirve exactamente para los recordatorios.
- **WhatsApp:** Cloud API de Meta (`modules/bot/adapters/transport/cloud-api-sandbox.adapter.ts`), como bot conversacional para reservar. Está fuera de alcance. No hay nada de Twilio.
- **IA:** adaptadores para OpenAI y Anthropic (`modules/bot/adapters/llm/registry.ts`). Discovery usa OpenAI con una sola tool forzada (`tool_choice`) para extraer la intención. No es tool calling sobre los endpoints de tRPC.
- **Clerk:** roles `org:admin` (dueño) y `org:member` (empleado), con un mapa de permisos en `packages/api/src/auth/capabilities.ts` y `orgProcedure(capability)`. Se reusa directo.
- **PWA:** ya existen `public/manifest.json`, `public/sw.js`, la ruta `/offline` y la tabla `PushSubscription`.
- **CI:** un `ci.yml` con format, lint, typecheck, build, tests unitarios, tests de schema, tests de integración (Postgres y Redis reales) y tests de frontend.

## 3. Reutilización por módulo

| Módulo | Reusar | Adaptar | Reescribir | Horas |
|---|---|---|---|---|
| Auth, orgs y permisos | Sí | Permisos nuevos y relacionar el usuario de Clerk con el barbero | | 3 |
| Modelo de datos | | | Sí: `Reservation` arrastra partidos, Mercado Pago y armado de equipos | 4 |
| Disponibilidad | Solo el patrón: `EXCLUDE USING gist`, `slot-cleanup-insert` y la zona horaria | | Sí: los 60 min están forzados en `lib/time-invariants.ts` y por CHECK en `migrations/add_reservation_integrity.sql` | 14–18 |
| Seña con comprobante | La lógica: hold, comprobante, aprobar o rechazar, purga | Los endpoints son `protectedProcedure`; hay que hacerlos públicos con un token por turno | | 8–10 |
| Cloudinary | Sí | | | 1–2 |
| Notificaciones | Push a los barberos | `notification-service` notifica a usuarios de la base, y el cliente no tiene cuenta | | 3 |
| WhatsApp | | | Sí: lo de Meta es un bot; solo hace falta enviar plantillas por Twilio | 4 |
| IA y tool calling | Tool forzada, validación con Zod, tolerancia a fallos, cuota en Upstash | Pasar de extraer la intención a proponer una acción y confirmarla | La transcripción de audio | 10–12 |
| UI de agenda | Componentes de shadcn/ui | | Sí: `grid-builder` es una grilla de canchas por hora; hace falta una línea de tiempo con duraciones variables | 14–18 |
| Panel del dueño | Layout | | Las vistas | 6–8 |
| PWA | Sí | Íconos y nombre | | 1–2 |
| Tests | Vitest, `createTestService` y el arnés de integración | | Los tests en sí | En cada fase |

## 4. Comparación de las tres opciones

| | create-t3-turbo actual | create-t3-app (una sola app) | Copia de Fulbbo por lista blanca |
|---|---|---|---|
| Horas de setup | 12–16 | 8–12 | **6–8** |
| Horas hasta la versión 1 | ~80 | ~75 | **~65** |
| Lo que se gana | Versiones nuevas | Menos piezas que mantener | Clerk, Cloudinary, QStash, PWA y CI que ya andan juntos |
| Lo que se pierde | Volver a cablear Clerk: las plantillas traen otra autenticación (no verificado a hoy) | Lo mismo, y los módulos de Fulbbo no encajan sin el monorepo | Nada que bloquee: Next 15.5 y Zod 3 están bien |
| Riesgo de romper algo | Medio | Medio | Bajo |

**Paquetes compartidos entre Fulbbo y la barbería: no conviene.** Es mejor duplicar el código. La separación legal se vuelve trivial y las dos apps van a evolucionar distinto. Compartir paquetes solo tiene sentido cuando haya un tercer producto.

**Nota legal (no es asesoramiento):** el `LICENSE` del repo es el MIT de la plantilla de T3 (copyright de Julius Marminge). Fulbbo no tiene licencia propia. Conviene que cualquier acuerdo societario diga explícitamente qué código queda dentro y fuera de cada producto, y hacer la copia antes de firmar.

## 5. Esquema de datos propuesto (Drizzle)

```text
// Every table carries tenantId. The tenant maps to the Clerk organization.
Tenant:        id, clerkOrgId (unique), slug (unique), name, timezone,
               slotStepMin (default 30), holdMinutes (default 30)
Professional:  id, tenantId, clerkUserId (nullable), slug, name, whatsapp,
               transferAlias, depositAmount (fixed), minLeadMinutes (default 30),
               cancellationNote, isActive   -- unique(tenantId, slug)
Service:       id, tenantId, name, isActive
ProfessionalService: id, tenantId, professionalId, serviceId, durationMin, price
WeeklySchedule: id, tenantId, professionalId, dayOfWeek, startTime, endTime
               -- several rows per day allow split shifts
ScheduleException: id, tenantId, professionalId (nullable = whole shop),
               startsAt, endsAt (timestamptz), kind: break | day_off | vacation
Resource:      id, tenantId, name   -- unused in v1
Booking:       id, tenantId, professionalId, serviceId (nullable),
               resourceId (nullable), kind: appointment | block,
               startsAt, endsAt (timestamptz),
               status: pending_deposit | confirmed | cancelled | completed | no_show,
               holdExpiresAt, clientName, clientPhone, accessToken (unique),
               depositAmount, depositProofPublicId, depositProofUploadedAt,
               depositResolvedAt, depositRejectionReason,
               cancelledBy (client | professional), cancelledAt, createdBy, timestamps
```

- **El bloqueo por un cliente sin turno es un `Booking` de tipo `block`.** La misma restricción impide que se pise con otros turnos, sin una tabla aparte. También sirve para que cada barbero cargue sus turnos ya dados.
- **Reservas simultáneas:** se reusa la restricción de Fulbbo con duración variable, en SQL crudo:
  `EXCLUDE USING gist (professional_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status IN ('pending_deposit','confirmed'))`.
  La base rechaza el segundo turno aunque lleguen al mismo tiempo. Usar `timestamptz` evita el truco de medianoche que Fulbbo necesita con fecha + hora.
- **Los holds vencidos se borran justo antes de insertar**, con el patrón de `slot-cleanup-insert`. No hace falta un cron frecuente.
- **Cualquier barbero:** se elige un candidato libre, se inserta, y si la base devuelve `23P01` se prueba con el siguiente. Se cobra el precio del barbero asignado.
- **La seña y el alias viven en `Professional`**, porque cada barbero cobra a su propia cuenta.

## 6. Plan por fases

| Fase | Tareas | Horas | ¿Para la prueba? |
|---|---|---|---|
| 0. Setup | Copiar por lista blanca, quitar Expo, app nueva de Clerk con login de Google, proyecto nuevo de Supabase con `btree_gist`, proyecto de Vercel y dominio | 8 | Sí |
| 1. Datos y motor | Esquema y migración con la restricción (2). Motor de disponibilidad con tests fuertes: duraciones, intervalo de 30 min, anticipación mínima, excepciones, bordes, zona horaria y cualquier barbero (8–10). Test de concurrencia contra Postgres real (3). Alta de barberos, servicios y horarios (4) | 17–19 | Sí |
| 2. Reserva pública y seña | Links `/{barberia}` y `/{barberia}/{barbero}` con servicios, horarios y nombre + teléfono (6). Hold, alias del barbero y subida del comprobante con token y límite de pedidos (5). El barbero aprueba o rechaza la seña de sus turnos, y purga (3). Cancelación del cliente desde su link, con aviso al barbero (2) | 16 | Sí |
| 3. PWA y panel | Agenda del día y vista semanal (8). Bloqueo rápido con un toque (3). Vista del dueño con todas las agendas, filtrable por barbero (5). Push al barbero por cada turno nuevo o cancelado (2) | 18 | Sí (la vista semanal puede esperar) |
| 4. Recordatorios | Twilio (3), programación con QStash `notBefore` al confirmar (2), cancelar o reprogramar (2) | 7 | Después |
| 5. Audios con IA | Grabar, transcribir, proponer la acción con una tool forzada y Zod, y aplicarla solo con confirmación | 10–12 | Después |

**Hasta la prueba (fases 0 a 3): unas 60–63 horas.** Con 2–3 horas por día hábil y 4–5 por día de fin de semana (unas 18–25 por semana), son unas 3 semanas.

**Recorte para llegar antes (unas 37 horas, unas 2 semanas):** fase 0, fase 1 completa, links públicos sin seña y la agenda del día con bloqueo rápido. Las señas se habilitan en la segunda semana de prueba. Para los recordatorios de la versión 1 alcanza con un botón «Recordar» que abra `wa.me/{teléfono}?text=...` desde el WhatsApp del propio barbero: no cuesta infraestructura y no toca sus números.

## 7. Riesgos y bloqueos

- **Nombre y dominio:** todavía no están decididos, y sin dominio no hay login en producción. Es lo primero que hay que resolver.
- **Límite de miembros en Clerk:** no está en el código (no hay ningún `maxAllowedMemberships`). Se configura en el dashboard (Organizations Settings) o por organización con la Backend API al crearla. Falta confirmar los números actuales del plan gratis.
- **Clerk en producción:** requiere DNS del dominio y credenciales propias de Google OAuth. En desarrollo usa credenciales compartidas, así que en local anda y en producción no. Suma 1 o 2 horas.
- **Vercel:** el plan gratis es solo para uso no comercial y permite crons diarios como mucho. Fulbbo usa crons cada 5 y 15 minutos, así que debe estar en Pro. Para la barbería: plan Pro (unos USD 20 al mes) o evitar crons frecuentes, que es lo que propone este plan.
- **Supabase gratis:** 2 proyectos y se pausa después de una semana sin uso.
- **Twilio:** registrar el número de WhatsApp pasa por Meta Business, y la verificación puede demorar (el mismo bloqueo que frenó al bot de Fulbbo). Aprobar plantillas lleva de horas a días y cada mensaje se paga. Por eso los recordatorios quedan fuera del camino crítico.
- **Reservas simultáneas:** resueltas por la restricción de la base, siempre que no se valide solo en la aplicación. El test de concurrencia es obligatorio.
- **Endpoints públicos:** reservar, subir el comprobante y cancelar son endpoints sin login, así que el token por turno y el límite de pedidos son obligatorios.
- **Zona horaria:** todo en `timestamptz`, convertido con `Tenant.timezone`. Nunca pasar un `Date` crudo a `sql`\`\`` de Drizzle: ya rompió producción en Fulbbo.

## 8. Decisiones tomadas y pendientes

| Tema | Decisión |
|---|---|
| Dedicación | 2–3 horas por día hábil y 4–5 por día de fin de semana (unas 18–25 por semana) |
| Seña | Monto fijo por barbero, transferido al alias del barbero |
| Quién aprueba la seña | El barbero de ese turno, porque el dinero va a su cuenta. El dueño solo la ve |
| Intervalo de horarios | Cada 30 minutos, configurable por barbería |
| Anticipación mínima | 30 minutos, configurable por barbero |
| Cancelación | El cliente cancela desde su link y el barbero recibe el aviso. La devolución la decide cada barbero; la app no toca pagos. Cada barbero puede mostrar su política como texto |
| Login | Solo Google: todos los barberos tienen Gmail |
| Turnos ya dados | No se migran. Cada barbero bloquea sus turnos futuros desde la agenda |
| Cualquier barbero | Se cobra el precio del barbero asignado |

**Pendientes:**

- Elegir el nombre del proyecto y comprar el dominio, antes de la fase 0.
- Confirmar con Leandro el intervalo de 30 minutos.
- Preguntar a cada barbero su anticipación mínima y su política de cancelación.

## 9. Decisión: no construir un core de reservas genérico todavía

**Decisión (3 de noviembre de 2026):** se prioriza la entrega de la app de barberos. No se arma un paquete o core reutilizable para otros nichos (estéticas, consultorios) hasta tener un segundo nicho validado con un cliente que pague.

**Por qué:**

- **Un solo caso de uso no alcanza para abstraer.** Recién con un segundo nicho real se ve qué es común de verdad.
- **Los nichos se parecen menos de lo que parece.** Las estéticas suelen pedir paquetes de sesiones, turnos que ocupan cabina y profesional a la vez, y fichas del cliente. Los consultorios médicos manejan datos de salud, con obligaciones legales serias en Argentina, además de obras sociales y turnos recurrentes.
- **Costo de oportunidad.** Un paquete genérico con su API, su configuración y sus tests suma unas 10–15 horas sobre un presupuesto de unas 60, y frena cada cambio posterior.

**Lo que sí se hace ahora, sin costo extra:**

- Nombres genéricos en el modelo: `Professional`, `Service`, `Resource` y `Booking`, nunca `Barber`.
- Motor de disponibilidad como función pura, sin conocimiento del rubro: recibe horarios, excepciones, turnos y duración, y devuelve los huecos libres.
- El vocabulario del nicho ("barbero", "corte") vive en la UI y en la configuración del tenant, no en la lógica.
- Campo `resource` opcional en el turno.

**Cuándo revisar esta decisión:** cuando firme un cliente de un segundo nicho. Aun entonces, la opción por defecto es seguir en el mismo repo con configuración por rubro, no un paquete aparte.

## 10. Resumen para un socio programador

- **Oportunidad:** un cliente real (barbería de General Roca, dueño + 8 barberos) que la prueba 2 semanas y después paga. Si funciona, se vende a otras barberías; es multitenant desde el día uno y el modelo sirve para otros rubros con turnos.
- **Qué hay hecho:** toda la base técnica de Fulbbo, en producción (sección 2).
- **Qué hay que construir:** el dominio de turnos de cero. Los problemas interesantes son el motor de disponibilidad con duraciones variables, las reservas simultáneas resueltas en Postgres, los endpoints públicos seguros y las zonas horarias.
- **Qué se busca:** alguien que lidere la implementación y tome decisiones técnicas. Dedicación, participación y propiedad del código se definen juntos y por escrito antes de arrancar.
- **Siguiente paso:** una charla de una hora para recorrer el código de base y el plan.
