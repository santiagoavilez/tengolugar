# Tengo Lugar — Production Readiness Audit & Implementation Plan

> **Uso:** entregar este archivo a Claude Code o Codex dentro de la raíz del repositorio. Actuá como Staff/Principal Engineer, Security Engineer, SRE y especialista en bases de datos y SaaS multi-tenant. Tu objetivo es **auditar el código real y corregir los riesgos**, no producir una checklist decorativa.
>
> **Proyecto:** `tengolugar.com` — aplicación de reservas online para barberías y profesionales independientes. La arquitectura, frameworks, infraestructura y servicios externos **deben descubrirse en el repositorio**; no des por hecho que utiliza un stack concreto.
>
> **Resultado esperado:** una auditoría reproducible, un backlog priorizado y cambios de código pequeños, probados y documentados que acerquen el sistema a un lanzamiento estable y seguro.

---

## 0. Contrato operativo del agente (OBLIGATORIO)

1. **Inspeccioná antes de modificar.** Leé instrucciones existentes (`AGENTS.md`, `CLAUDE.md`, README, documentación de arquitectura), manifests, lockfiles, configuraciones, rutas, middlewares, modelos, migraciones, tests, workflows y despliegue. Detectá el package manager y comandos reales. No inventes archivos, endpoints ni capacidades.
2. **No ejecutes cambios destructivos** en producción: nada de `DROP`, truncados, reseteos, borrados masivos, rotación de secretos, activación de cobros, envíos reales de WhatsApp/email, cambios de DNS o despliegues productivos sin autorización explícita. No uses datos reales de clientes para pruebas.
3. **Respetá la intención del producto.** No reescribas el stack, la arquitectura ni la UI por gusto. Implementá el cambio mínimo seguro y mantenible que solucione cada hallazgo.
4. **No fabriques resultados.** Si faltan credenciales, una instancia de staging o acceso a proveedores, implementá el código y dejá instrucciones manuales precisas. Marcá el control `BLOCKED` o `NEEDS_MANUAL_SETUP`, nunca `DONE`.
5. **Trazabilidad obligatoria.** Cada hallazgo debe citar `ruta:línea` (o comando/evidencia observada), describir impacto, probabilidad, reproducción y validación de la solución. No incluyas tokens, passwords, PII ni cadenas de conexión en logs o reportes.
6. **Separá hallazgos de hipótesis.** Estados admitidos: `PASS`, `FAIL`, `PARTIAL`, `NOT_APPLICABLE`, `UNVERIFIED`, `BLOCKED`. No declarar ausencia de una vulnerabilidad sin haber investigado las rutas y controles relevantes.
7. **Primero protegé los invariantes:** una reserva no puede ocupar dos veces el mismo recurso/horario; un tenant no puede ver ni modificar datos ajenos; un pago o webhook no puede crear efectos duplicados; un fallo parcial debe poder reintentarse con seguridad.
8. **Trabajá en iteraciones pequeñas:** diagnóstico -> test de regresión (cuando sea viable) -> fix -> tests -> actualización del reporte -> siguiente hallazgo. Evitá una mega-PR con todo mezclado.
9. **No instales servicios de pago ni cambies de proveedor automáticamente.** Proponé alternativas y costo estimado en el informe; usá servicios existentes si ya están configurados.
10. **No bloquees la auditoría por una pregunta que pueda resolverse leyendo el repo.** Si el cambio requiere una decisión de negocio, legal, gasto o acceso externo, marcá el bloqueo y continuá con lo independiente.
11. **En cada iteración corré los comandos disponibles** de typecheck, lint, unit/integration tests y build según corresponda. Documentá los fallos preexistentes por separado; no marques un test como pasado si no se ejecutó.
12. **No te detengas después de entregar el informe.** Una vez completada la auditoría inicial, empezá a implementar los P0 que sean seguros de ejecutar localmente, sin solicitar aprobación por cada cambio ordinario de código. Detenete ante acciones irreversibles o externas.

## 1. Entregables dentro del repositorio

Crear/actualizar estos documentos (adaptando ubicación a convenciones existentes):

- `docs/production/READINESS_AUDIT.md`: evaluación del estado actual con evidencia.
- `docs/production/READINESS_BACKLOG.md`: tabla priorizada, dependencias, esfuerzo y estado.
- `docs/production/OPERATIONS_RUNBOOK.md`: diagnóstico de incidentes, mitigación, alertas, restauración, rollback y responsables pendientes de definir.
- `docs/production/RELEASE_CHECKLIST.md`: checklist para cada despliegue.
- `docs/production/ENVIRONMENT_MATRIX.md`: variables de entorno **solo nombres**, propósito, obligatoriedad, entorno y proveedor; nunca valores secretos.
- `docs/production/DECISIONS.md`: decisiones y trade-offs técnicos (ADR liviano).

**Formato mínimo de cada hallazgo:**

| Campo | Contenido requerido |
|---|---|
| ID | `SEC-001`, `BOOK-001`, `DB-001`, etc. |
| Prioridad | P0 / P1 / P2 |
| Estado | PASS / FAIL / PARTIAL / NOT_APPLICABLE / UNVERIFIED / BLOCKED |
| Riesgo | Impacto técnico y de negocio, escenario concreto |
| Evidencia | `archivo:línea`, test, query, config o salida de comando sin secretos |
| Remediación | Cambio mínimo y archivos previstos |
| Verificación | Prueba objetiva / comando / comportamiento esperado |
| Dependencias | Secretos, consola, staging, decisiones externas |
| Resultado | Commit o archivos modificados, test ejecutado y observaciones |

**Criterio de prioridad:**
- **P0 — Bloqueante:** acceso cruzado entre tenants, pérdida/corrupción de datos, overbooking, filtración de secretos, auth bypass, pagos duplicados, ausencia de recuperación para datos críticos, exposición pública de superficies administrativas.
- **P1 — Antes de escalar tráfico:** alertas, métricas, Web Vitals, optimización de consultas, privacidad/consentimiento, resiliencia de notificaciones, pruebas de flujos críticos, accesibilidad y SEO públicos.
- **P2 — Evolución:** análisis de funnels profundo, experimentación, optimizaciones marginales, sofisticación de dashboards, load tests avanzados y capacidades opcionales.

> Estas prioridades son una guía: elevá cualquier hallazgo a P0 si su impacto real lo exige. No fuerces P0 para controles no aplicables.

---

## 2. Fase A — Reconocimiento y baseline (sin tocar la funcionalidad)

### A1. Mapa de arquitectura

- [ ] Identificar lenguaje, framework, monorepo/workspaces, package manager, versiones de runtime y soporte.
- [ ] Enumerar entry points, páginas públicas, paneles internos, API endpoints, middleware, background jobs, cron, webhooks y workers.
- [ ] Identificar proveedor(es) de auth, base(s) de datos, ORM/query builder, cache, colas, object storage, hosting, CDN y DNS mediante evidencia del repo.
- [ ] Identificar integraciones: WhatsApp/Meta, email/SMS, pagos, mapas, analytics, error tracking, cualquier proveedor adicional.
- [ ] Mapear objetos y roles: cliente, profesional, negocio/tenant, staff/admin, propietario, reservas, disponibilidad, servicios, pagos, notificaciones.
- [ ] Dibujar flujo: descubrimiento -> disponibilidad -> reserva -> confirmación -> recordatorio -> cancelación/reprogramación.
- [ ] Determinar entornos realmente disponibles: local, preview, staging, production, y diferencias de configuración.
- [ ] Detectar archivos/configuraciones huérfanos, dependencias duplicadas, flags antiguos y TODO/FIXME críticos.

### A2. Baseline reproducible

- [ ] Instalar dependencias sin alterar inesperadamente el lockfile.
- [ ] Ejecutar comandos reales existentes: lint, typecheck, test, build y security/dependency audit; registrar versiones y salida resumida.
- [ ] Revisar workflows CI/CD y protección de ramas.
- [ ] Localizar fixtures/seed y estrategia de prueba con DB aislada.
- [ ] Medir bundle y baseline de performance **solo si hay entorno y herramientas disponibles**; separar laboratorio de métricas de usuarios reales.
- [ ] Revisar configuración HTTP/caching/CDN y robots/sitemap si existe sitio público.
- [ ] Crear reporte de arquitectura, riesgos y línea base antes de cambios de implementación.

**Salida de Fase A:** inventario técnico + matriz de riesgos P0/P1/P2 + comandos de validación + backlog ordenado por dependencia. Seguí a Fase B en la misma ejecución si es viable.

---

## 3. Fase B — Auditoría obligatoria por dominio

### SEC — Seguridad de aplicación, autenticación y multi-tenancy [P0]

- [ ] Aplicar una revisión basada en OWASP ASVS y Top 10 a las superficies realmente presentes.
- [ ] Comprobar autorización **server-side** en cada acción sensible; nunca confiar en `tenantId`, `businessId`, `userId`, rol, precio o estado enviado por cliente.
- [ ] Probar IDOR/BOLA: usuario de tenant A no puede leer, listar, editar, cancelar ni exportar recursos de tenant B, incluso cambiando IDs directamente.
- [ ] Revisar RBAC/ABAC, invitaciones, rol staff, escalamiento de privilegios y validación de pertenencia a negocio.
- [ ] Verificar sesiones, expiración, rotación/revocación y cookie flags `HttpOnly`, `Secure`, `SameSite` cuando correspondan.
- [ ] Revisar CSRF según tipo de autenticación, CORS con allowlist, redirecciones abiertas y endpoints públicos/privados.
- [ ] Validar entradas en servidor con schemas y límites de payload; evitar SQL injection, XSS, SSRF, path traversal, template injection y deserialización insegura.
- [ ] Implementar rate limiting y anti-abuse en login, OTP, verificación, reservas, consultas costosas y endpoints públicos; no generar enumeración de cuentas.
- [ ] Revisar secretos: `.env*`, CI, variables `NEXT_PUBLIC_*`/equivalentes, logs, sourcemaps, bundles, Git history; no exponer credenciales de servidor al navegador.
- [ ] Revisar headers apropiados: CSP gradual, `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy`, HSTS si TLS estable, `Permissions-Policy` según necesidad; evitar configuraciones que rompan mapas/auth.
- [ ] Evaluar bibliotecas vulnerables y cadena de suministro (lockfiles, permisos CI, acciones externas pinneadas cuando aplique).
- [ ] Auditar webhooks: firma auténtica calculada sobre body correcto, timestamp/replay protection si proveedor soporta, idempotencia y errores seguros.
- [ ] Revisar manejo de datos personales (teléfono, nombre, email, horarios, historial) en respuestas, logs y observabilidad.
- [ ] Si hay uploads: validación de tipo/tamaño, controles de acceso, rutas/URLs firmadas y límites antiabuso.

**Acceptance:** tests negativos para acceso cruzado, payload manipulado y endpoints privilegiados; ninguna ruta sensible depende solo de controles frontend.

### BOOK — Integridad de reservas y concurrencia [P0]

- [ ] Documentar reglas de negocio exactas: disponibilidad, duración, buffers, horarios, descansos, feriados, zona horaria, cancelaciones, expiración y solapamientos.
- [ ] Asegurar invariantes de no-solapamiento mediante transacciones, locks/constraints apropiados y operaciones atómicas: un simple `SELECT` previo **no es suficiente**.
- [ ] Probar carreras con 2+ solicitudes simultáneas sobre mismo staff/recurso/intervalo: **como máximo una** debe confirmar si existe conflicto.
- [ ] Probar slots de duración diferente y solapamiento parcial; no asumir que todos inician en intervalos discretos.
- [ ] Asegurar idempotencia al reintentar `createBooking`, `confirm`, `cancel`, `reschedule` y webhooks; considerar claves de idempotencia y unicidad.
- [ ] Verificar transiciones de estado válidas: pendiente, confirmada, cancelada, completada, no-show, etc. según modelo real.
- [ ] Garantizar que cancelación/reprogramación libere disponibilidad correctamente sin duplicar side effects.
- [ ] Definir timezone por negocio/profesional; guardar instantes coherentes en DB (normalmente UTC) y convertir para display, feriados y horarios locales.
- [ ] Revisar cambios de horario de verano, cruces de medianoche y fronteras de fecha, incluso si el negocio inicial opera en Argentina.
- [ ] Probar permisos, fechas pasadas, límites de anticipación, cambios de precio, servicios deshabilitados y staff sin disponibilidad.
- [ ] Verificar que email/WhatsApp son side effects posteriores y que errores de proveedor no crean reservas fantasma ni anulan transacciones ya confirmadas.

**Acceptance:** pruebas de concurrencia y de transiciones; ninguna doble reserva posible en las reglas soportadas; comportamiento determinista ante reintentos.

### DB — Base de datos, consultas, integridad y migraciones [P0/P1]

- [ ] Identificar tablas, relaciones, cardinalidades, multi-tenancy, FK, índices, unicidad y reglas `ON DELETE`.
- [ ] Auditar consultas N+1 en dashboards, listados de reservas, horarios, staff, negocios y reseñas; medir cantidad de queries con fixtures de 1/10/100 registros.
- [ ] Analizar consultas frecuentes con `EXPLAIN (ANALYZE, BUFFERS)` **solo en entorno seguro**, o equivalente; identificar scans, sort costosos y joins sin índices.
- [ ] Agregar índices basados en filtros reales (ej.: tenant + fecha + estado), no índices indiscriminados; documentar costo de escritura y planes antes/después.
- [ ] Comprobar paginación, límites de respuesta y filtros server-side en endpoints de listas; preferir keyset/cursor donde convenga.
- [ ] Comprobar integridad referencial, unicidad e invariantes de negocio también en DB donde sea factible.
- [ ] Revisar pooling y límite de conexiones especialmente en serverless; timeouts y transacciones cortas.
- [ ] Revisar índices/constraints y migraciones para evitar locks largos; plan de despliegue expand/contract para cambios incompatibles.
- [ ] Evitar consultas duplicadas, fetch waterfalls, serialización de campos innecesarios y lectura de datos de otros tenants.
- [ ] Probar migraciones sobre DB efímera o staging con datos ficticios representativos; nunca aplicar migración riesgosa en producción por sorpresa.
- [ ] Confirmar estrategia de retención/borrado/exportación y restauración consistentes.

**Acceptance:** pruebas de DB y comparación de consultas/latencia antes y después; migraciones reversibles cuando sea viable y con plan de recuperación cuando no.

### BACKUP — Resiliencia, recuperación y continuidad [P0]

- [ ] Determinar si backups automáticos **realmente están habilitados** en el proveedor y frecuencia/retención documentadas.
- [ ] Definir RPO/RTO propuestos según impacto comercial y costo; confirmar con owner antes de prometer valores.
- [ ] Verificar procedimiento de restauración en un entorno aislado, sin sobrescribir producción.
- [ ] Considerar PITR si proveedor/plan lo soporta y el riesgo lo justifica; validar sus limitaciones.
- [ ] Inventariar archivos y otros datos fuera de DB incluidos/excluidos del backup (storage, configuraciones, claves de cifrado).
- [ ] Documentar incidentes: DB caída, proveedor de auth caído, WhatsApp no disponible, despliegue defectuoso, credenciales comprometidas.
- [ ] Probar rollback de código y compatibilidad con migraciones; rollback de aplicación no implica rollback automático de schema.

**Acceptance:** procedimiento de restauración documentado y evidencia de test en entorno aislado; lo no verificable queda BLOCKED.

### OBS — Observabilidad, errores, alertas y salud [P0/P1]

- [ ] Detectar si ya existe Sentry, equivalente u observabilidad nativa del hosting. Evitar duplicación innecesaria.
- [ ] Instrumentar excepciones no manejadas frontend/backend, rutas críticas, errores de jobs y webhooks, con source maps seguros.
- [ ] Filtrar PII y secretos de eventos, breadcrumbs, URLs, headers, request bodies y session replay. Sampling razonable y costo controlado.
- [ ] Incorporar logs estructurados con niveles, `requestId`/`correlationId`, servicio, entorno, endpoint/acción y duración sin PII.
- [ ] Definir convenciones de errores seguros para el usuario y logs internos con información suficiente para depurar.
- [ ] Añadir health checks apropiados (liveness/readiness si runtime lo permite); **no exponer** detalles internos/credenciales al público.
- [ ] Medir latencia, error rate, volumen por endpoint, DB slow queries, jobs fallidos y tasa de fallos de reserva.
- [ ] Crear alertas accionables: caída real, aumento sostenido de errores, no se confirman reservas, jobs acumulados, DB agotada, webhook fallido; evitar alert fatigue.
- [ ] Considerar uptime monitoring externo y pruebas sintéticas del flujo de reserva sin generar reservas reales ni costos inesperados.
- [ ] Instrumentar métricas de resultado de negocio sin incluir identidad/PII en etiquetas de alta cardinalidad.

**Acceptance:** provocar un error controlado en staging/test y verificar trazabilidad hasta la herramienta; si requiere acceso a cuenta externa, dejar prueba manual detallada.

### PERF — Performance, Web Vitals y frontend [P1]

- [ ] Establecer baseline móvil de LCP, INP, CLS, TTFB y tamaño JS (p75 de RUM cuando exista; Lighthouse como proxy de laboratorio).
- [ ] Fijar objetivos iniciales: LCP <= 2.5 s, INP <= 200 ms, CLS <= 0.1 en p75; budgets de bundle y API acordes al producto.
- [ ] Inspeccionar client/server boundaries, SSR/RSC/SSR cache (si aplica), waterfalls y exceso de JS, hydration, renders innecesarios.
- [ ] Optimizar imágenes (formatos, `sizes`, lazy loading y dimensiones), fuentes (preload/subsets) y CSS bloqueante.
- [ ] Auditar caché HTTP y de datos; evitar cachear respuestas privadas entre tenants/usuarios.
- [ ] Revisar loading/empty/error states y UX en móviles lentos; skeletons sin layout shift.
- [ ] Diferir scripts de terceros no esenciales (Clarity, analytics, widgets) y respetar consentimiento.
- [ ] Optimizar mapas para evitar JS pesado cuando no son necesarios; cargar por demanda y manejar errores de API.
- [ ] Evaluar APIs lentas con métricas reales antes de crear capas de caché prematuras.

**Acceptance:** comparación reproducible antes/después en páginas públicas y flujo de reserva, con condiciones de medición idénticas.

### ANALYTICS — Analítica de producto y conversión [P1]

- [ ] Detectar stack existente (GA4, PostHog, Plausible, etc.) y decidir si hace falta uno; evitar duplicar herramientas.
- [ ] Diseñar event taxonomy versionada, nombres claros y payloads **sin PII**.
- [ ] Eventos sugeridos, ajustables al flujo real: `business_page_viewed`, `service_selected`, `staff_selected`, `availability_viewed`, `slot_selected`, `booking_started`, `booking_confirmed`, `booking_failed`, `booking_cancelled`, `signup_started`, `signup_completed`, `business_onboarding_completed`.
- [ ] Separar acciones confirmadas en servidor de clicks frontend para no inflar reservas/conversiones.
- [ ] Instrumentar funnels y tasas: visita -> selección servicio -> elección slot -> reserva confirmada; onboarding del negocio -> primer horario disponible -> primera reserva.
- [ ] Documentar estrategia de identificadores pseudónimos, consentimientos y retención. No enviar teléfono, nombres, email, códigos OTP, URLs con tokens, ni detalles de citas a herramientas de terceros.
- [ ] Asegurar que eventos no fallan el flujo de reserva y que no se emiten duplicados en reintentos.

**Acceptance:** catálogo de eventos, tests básicos y verificación en entorno seguro; dashboards externos quedan manuales si faltan accesos.

### PRIV — Cookies, privacidad y cumplimiento [P1; P0 si es exigencia legal aplicable]

- [ ] Inventariar cookies, storage del navegador y SDKs; clasificarlos como estrictamente necesarios, analítica, marketing o funcionales según uso real.
- [ ] Implementar mecanismo de consentimiento **cuando lo exija el marco legal aplicable**: no cargar scripts no esenciales antes de consentimiento válido, opción rechazar/aceptar/ajustar y revocación posterior.
- [ ] No asumir que un banner genérico cumple todas las jurisdicciones. Identificar mercados atendidos (Argentina, Colombia, UE, etc.) y solicitar revisión legal de base jurídica, textos y retención.
- [ ] Crear/actualizar enlaces visibles a política de privacidad, cookies y términos; texto legal debe ser validado por responsable legal antes de publicarse.
- [ ] Documentar finalidades, categorías de datos, proveedores y transferencias internacionales, períodos de retención, derechos y contacto.
- [ ] Asegurar que Clarity/session replay no recoja formularios, teléfonos, mensajes, datos sensibles o URLs con códigos; desactivar captura o enmascarar por defecto según proveedor.
- [ ] Considerar mecanismos de exportación, corrección y eliminación de datos conforme al marco aplicable y obligaciones de conservación.
- [ ] Revisar consentimiento diferenciado para recordatorios operativos, mensajes transaccionales y marketing según canal/proveedor/jurisdicción.

**Acceptance:** prueba automatizada/manual de navegador limpio -> rechazo -> ausencia de scripts/cookies no necesarios; aceptación -> carga; revocación -> bloqueo futuro y borrado de cookies cuando técnicamente posible.

### MSG — WhatsApp, email, colas, cron y notificaciones [P1/P0 si afecta integridad]

- [ ] Enumerar templates, categorías, IDs, idiomas, variables, opt-in, permisos, token expiry y configuración por entorno.
- [ ] Verificar firmas, retries, timeout, backoff exponencial y idempotencia en webhooks y procesamiento de mensajes.
- [ ] Evitar envío de mensajes duplicados al reintentar una reserva, cron o webhook.
- [ ] Usar outbox/job queue si es necesario para separar commit de reserva de entrega de notificación; no enviar mensajes reales en tests.
- [ ] Asegurar que recordatorios no se envían para reservas canceladas, reprogramadas o de horario vencido; contemplar timezone del negocio.
- [ ] Revisar secretos cron, protección de endpoint y exclusión mutua/locking para ejecuciones solapadas.
- [ ] Registrar resultado de entrega, fallos y reintentos sin exponer PII innecesaria.
- [ ] Evaluar comportamiento ante cuotas, rate limits y caída de Meta/proveedor.

**Acceptance:** tests de retry, duplicados, cancelación, fallo externo y autenticación de webhooks/cron.

### CI — CI/CD, despliegues y calidad [P0/P1]

- [ ] Pipeline reproducible: instalación lockfile, lint, typecheck, tests, build; fallar cuando falle un control obligatorio.
- [ ] Separación de secrets por entorno; permisos mínimos CI y proveedores; nunca publicar `.env` ni valores en build logs.
- [ ] Branch protection/reviews cuando estén disponibles; dependabot/renovate o mecanismo equivalente y evaluación de vulnerabilidades reales.
- [ ] Tests unitarios, integración DB y E2E de flujos críticos con fixtures deterministas.
- [ ] Tests E2E prioritarios: usuario público reserva; staff confirma/consulta; cancelación; conflicto de slot; acceso prohibido entre tenants; proveedor externo falla.
- [ ] Estrategia staging/preview y gates de release. Separar migraciones de código si lo requiere el stack.
- [ ] Flags/config de funcionalidades riesgosas; rollback y despliegue incremental si la plataforma lo admite.
- [ ] Definir checklist post-deploy: health, login, lectura disponibilidad, reserva sintética segura, monitoreo, error rates.

**Acceptance:** CI verde con test de una ruta pública y varias rutas críticas; procedimiento de rollback probado o explicitamente pendiente.

### SEO/A11Y — Descubrimiento, accesibilidad y mobile [P1]

- [ ] Metadatos únicos y compartibles (title, description, canonical, Open Graph) para páginas públicas de negocios.
- [ ] Robots/sitemap correctos; no indexar dashboard, auth privada, tokens, previews o contenidos no públicos.
- [ ] Structured data solo si describe datos reales disponibles y cumple guías vigentes de buscadores.
- [ ] Revisar errores 404/410, redirects, URLs canónicas, páginas vacías y contenido duplicado.
- [ ] Auditar WCAG 2.2 AA de flujos esenciales: labels, foco visible, teclado, contraste, anuncios de errores, tamaños táctiles y lectores de pantalla.
- [ ] Verificar layouts móviles, viewport y formularios con teclado virtual.

**Acceptance:** tests automáticos de accesibilidad más revisión manual de navegación con teclado para reservar.

### BUSINESS — Métricas operativas y soporte [P2/P1]

- [ ] Definir indicadores: reservas intentadas/confirmadas/canceladas, conversión, fallos de confirmación, entregas de recordatorios, negocios activos, activación y retención.
- [ ] Diferenciar métricas técnicas de métricas de producto y evitar que herramientas de analítica sean sistema de registro.
- [ ] Documentar un flujo seguro de soporte para localizar una reserva a través de IDs internos con autorización, sin consultas indiscriminadas a PII.
- [ ] Establecer proceso simple de respuesta a incidentes y quién recibe alertas.

---

## 4. Fase C — Implementación iterativa (arrancar en esta ejecución)

### Orden de trabajo obligatorio

**Sprint 0 — Baseline y pruebas de regresión**
1. Completar inventario y documentación de Fase A.
2. Elegir 3–5 journeys principales y crear tests donde no existan.
3. Registrar riesgos y dependencias. No implementar integraciones innecesarias antes de comprender el sistema.

**Sprint 1 — P0: evitar daño irreversible**
1. Corregir IDOR/BOLA y permisos entre tenants/roles.
2. Corregir integridad, concurrencia e idempotencia de reservas.
3. Corregir validaciones server-side, rate limits críticos y webhooks expuestos.
4. Corregir secretos expuestos (sin rotarlos por cuenta propia) y vulnerabilidades explotables.
5. Asegurar constraints/indexes fundamentales y manejo de transacciones.
6. Documentar backup/restore y elevar a bloqueo de lanzamiento cualquier restauración no verificada.

**Sprint 2 — P0/P1: poder detectar y recuperar fallos**
1. Centralizar manejo de errores y logs estructurados sin PII.
2. Instrumentar Sentry o herramienta ya existente, con filtros de datos y sampling.
3. Configurar health checks, métricas y alertas accionables; separar configuración externa pendiente.
4. Asegurar CI y pasos de rollback/migraciones.
5. Fortalecer jobs de recordatorio, retries e idempotencia.

**Sprint 3 — P1: velocidad, privacidad y adquisición**
1. Medir/corregir N+1, queries lentas y bundles costosos según evidencia.
2. Auditar Core Web Vitals, móvil, imágenes, fuentes, mapas y scripts terceros.
3. Implementar inventario/gestión de cookies y consentimiento según requisitos aplicables.
4. Agregar taxonomía de eventos y funnels sin PII ni dobles conteos.
5. Auditar SEO público y accesibilidad de la reserva.

**Sprint 4 — P2: madurez operativa**
1. Dashboards de negocio/operación y SLO preliminares.
2. Pruebas de carga realistas en staging con datos sintéticos.
3. Afinar costos, alertas, retención y documentación de incidentes.

### Bucle de implementación por hallazgo

Para cada ticket del backlog, en orden de riesgo y dependencias:

1. Reproducir el problema o demostrarlo con evidencia.
2. Añadir/actualizar un test que falle antes del fix cuando sea viable.
3. Aplicar el cambio más simple que preserve comportamiento esperado.
4. Ejecutar tests focalizados y checks globales disponibles.
5. Revisar regresiones, impacto multi-tenant, errores y seguridad de logs.
6. Actualizar `READINESS_AUDIT.md` y `READINESS_BACKLOG.md` con estado y evidencia.
7. Informar archivos cambiados, razón, comandos ejecutados, resultados y pendientes manuales.
8. Continuar con el siguiente P0 seguro. No parar solo para enumerar recomendaciones.

No sobreoptimices: un índice o un contador agregado sin medición puede ser peor que el problema inicial. Documentá claramente before/after.

---

## 5. Matriz de escenarios de prueba de alto valor

| Escenario | Resultado esperado | Prioridad |
|---|---|---|
| Usuario de negocio A consulta/edita reserva de B | 403/404 seguro, sin fuga de datos | P0 |
| Dos clientes reservan el mismo staff y slot en paralelo | A lo sumo una confirmación válida | P0 |
| Reintento del mismo request de reserva | Sin reserva ni mensaje duplicado | P0 |
| Reintento de webhook | Side effect procesado una sola vez | P0 |
| Fecha/zona horaria límite y solapamiento parcial | Slot calculado y validado correctamente | P0 |
| Usuario modifica `businessId`, precio o estado en payload | El servidor impone permisos y reglas reales | P0 |
| Caída de WhatsApp al confirmar reserva | Reserva íntegra; fallo recuperable sin doble envío | P0/P1 |
| Cron de recordatorio ejecutado en paralelo | No duplica mensajes | P1 |
| Página de negocio con 100 servicios/reservas | Queries acotadas y paginación | P1 |
| Rechazar cookies opcionales desde navegador nuevo | No se cargan trackers que requieran consentimiento | P1 |
| Reservar desde móvil lento y con teclado | Flujo usable y sin layout shifts graves | P1 |
| Error controlado en staging | Sentry/log con correlación, sin PII | P1 |
| Migración sobre staging + rollback código | Esquema y aplicación compatibles | P0/P1 |
| Restaurar backup en entorno aislado | Datos e integridad verificados | P0 |

---

## 6. Definition of Done global

Una tarea solo puede marcarse `DONE` cuando:

- [ ] Existe evidencia del problema o justificación del control.
- [ ] El cambio está implementado en el repositorio (o está documentado como configuración externa pendiente; en ese caso **no** es DONE).
- [ ] Tiene pruebas adecuadas y el agente reporta qué pudo ejecutar realmente.
- [ ] No rompe flujos críticos ni aislamiento entre tenants.
- [ ] No añade secretos ni PII a cliente, logs, analytics o tracking.
- [ ] Quedan documentados archivos cambiados, riesgos residuales y pasos manuales.
- [ ] El backlog, auditoría y checklist de release están actualizados.

### Gate de lanzamiento

**No recomendar producción** si existe cualquier P0 `FAIL` sin mitigación y aceptación explícita de riesgo por owner. Requerir evidencia positiva del control de reservas concurrentes, autorización multi-tenant, integridad DB, manejo seguro de secretos y estrategia de recuperación. Un control desconocido/no verificable es deuda de validación, no un PASS.

---

## 7. Respuesta que debe dar el agente al terminar cada sesión

```text
PRODUCTION READINESS — TENGO LUGAR

1. Arquitectura descubierta (evidencia del repo, sin suposiciones)
2. Estado: P0 FAIL / PARTIAL / PASS / BLOCKED; P1; P2
3. Top 5 riesgos concretos y por qué importan
4. Cambios implementados (ID, archivos, comportamiento)
5. Pruebas ejecutadas: comando -> PASS/FAIL/SKIPPED y motivo
6. Métricas before/after disponibles (o “no medido”)
7. Setup manual pendiente: proveedor, pantalla/variable, cómo verificar
8. Riesgos residuales y migraciones/rollbacks necesarios
9. Próximos 3 tickets concretos por prioridad/dependencia
10. Veredicto: NOT_READY / CONDITIONAL / READY (justificado)
```

**Primer comando conceptual para Claude Code / Codex:**

> Leé íntegramente `PRODUCTION_READINESS_TENGOLUGAR.md` e instrucciones existentes del repositorio. Hacé la Fase A completa; creá los documentos bajo `docs/production/`; auditá todos los dominios de Fase B con evidencia `archivo:línea`; ordená el backlog por riesgo y dependencias. **Después comenzá a implementar los P0 locales y seguros**, con tests y commits lógicos si el flujo del repositorio lo permite. No pidas permiso por cada modificación normal. No modifiques producción, secretos, datos reales ni proveedores externos sin autorización. Al finalizar dejá el repositorio compilando cuando sea factible, los reportes actualizados y un resumen verificable. Si el contexto se agota, preservá el estado y continuá en la siguiente sesión desde el backlog, sin repetir trabajo ya realizado.

---

## 8. Referencias técnicas para contrastar durante la auditoría

Consultar versiones actuales de documentación oficial cuando exista acceso a internet (no suponer que todas las recomendaciones son universales):

- OWASP ASVS: https://owasp.org/www-project-application-security-verification-standard/
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/
- Web Vitals: https://web.dev/articles/vitals
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- Sentry (según framework): https://docs.sentry.io/
- MDN HTTP Security: https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP
- Meta WhatsApp Cloud API: https://developers.facebook.com/docs/whatsapp/cloud-api/

> Este documento es un plan de ingeniería, no una certificación de seguridad ni asesoría legal. La elección final de herramientas, metas SLO y obligaciones de privacidad depende del código, los proveedores, el mercado y las restricciones reales del proyecto.
