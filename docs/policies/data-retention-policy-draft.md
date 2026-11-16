# DB-003 — Política provisional de retención y supresión de datos

**Producto:** TengoLugar.com  
**Estado:** BORRADOR INTERNO — NO REVISADO POR ASESORÍA LEGAL  
**Versión:** 0.1  
**Fecha:** 2026-11-16  
**Propietario:** Equipo de TengoLugar  
**Ámbito inicial:** SaaS de reservas para barberos independientes en Argentina; extensible a barberías, peluquerías y centros de estética.

> **AVISO IMPORTANTE:** Este documento es una propuesta técnica y operativa, **no constituye asesoramiento jurídico ni una política de privacidad lista para publicar**. Todos los plazos y reglas indicados como propuestas están sujetos a validación legal, análisis de finalidades, jurisdicciones y proveedores. No presentar el contenido como aprobado por un abogado.

## 0. INSTRUCCIÓN PRIORITARIA PARA CODEX / CLAUDE CODE

**No implementar DB-003 en esta ejecución.**

1. Leer este archivo como definición **provisional y modificable** de la política de retención.
2. Registrar en el backlog que `DB-003` queda **DIFERIDO / PENDIENTE DE REVISIÓN LEGAL Y PRIORIZACIÓN**; no marcarlo `DONE`, `IMPLEMENTED` ni `COMPLIANT`.
3. **No modificar** esquema de base de datos, migraciones, endpoints, jobs/cron, políticas RLS, pantallas, flujos de exportación o eliminación, ni scripts de borrado por causa de DB-003.
4. **No ejecutar operaciones destructivas**, ni eliminar o anonimizar datos existentes.
5. Si el repositorio tiene un archivo de seguimiento de auditoría/backlog, actualizar **únicamente el estado y una referencia a este documento**, sin tocar código. Si no existe, no crear infraestructura adicional para DB-003.
6. **Continuar inmediatamente con la siguiente tarea pendiente de la auditoría**, siguiendo su orden y las instrucciones ya vigentes en el repositorio. No detener el proceso para solicitar aprobación de DB-003, salvo bloqueo real de cumplimiento o seguridad que impida legítimamente avanzar.
7. Al finalizar, informar: `DB-003 diferido (política v0.1 documentada; implementación no realizada)` y cuál fue la siguiente tarea abordada.

**Condición de lanzamiento:** Antes de recopilar datos personales de clientes reales, verificar que existan aviso de privacidad apropiado, contacto para solicitudes y un procedimiento operativo seguro y oportuno para atender acceso, rectificación y supresión. Si no existen, reportarlo como **bloqueador previo al lanzamiento**; esta instrucción de diferir la automatización no autoriza incumplir obligaciones aplicables.

---

## 1. Objetivo y principios

TengoLugar administra reservas y ofrece a cada negocio un historial útil para atención, operaciones y métricas. La política busca equilibrar continuidad del servicio, utilidad del historial, minimización de datos y derechos de las personas.

- **No establecer borrado automático arbitrario** de todas las reservas históricas a los 30, 90 o 730 días.
- **No establecer retención eterna e incondicional** de datos personales.
- Conservar datos solo mientras exista una finalidad concreta, vigente y legítima, o una obligación de conservación aplicable.
- Separar los **hechos comerciales** (fecha, servicio, precio, estado, métricas) de los **identificadores personales** (nombre, teléfono, email, notas identificatorias).
- Diseñar futuras medidas de supresión y anonimización sin destruir estadísticas comerciales cuando estas puedan conservarse legalmente y sin identificar personas.
- Revisar la política ante cambios de producto, regulación, jurisdicción, finalidad o proveedores.

## 2. Sujetos y responsabilidades

- **Negocio / profesional:** usuario de TengoLugar que gestiona servicios, agenda y relaciones con sus clientes.
- **Cliente final:** persona que solicita o recibe un turno.
- **TengoLugar:** proveedor SaaS. Según el tratamiento concreto, puede actuar como responsable de datos de cuentas y como encargado/procesador respecto de datos tratados por cuenta del negocio. **Esta asignación es provisional y requiere revisión contractual y jurídica**; no se asume que todos los tratamientos comparten el mismo rol.
- Las solicitudes de titulares deben enrutarse al responsable correspondiente, sin dejar de cumplir los deberes que correspondan a TengoLugar.

## 3. Categorías de datos y reglas propuestas

| Categoría | Retención provisional | Tratamiento futuro / observaciones |
|---|---|---|
| Cuenta del negocio y configuración | Mientras esté activa y luego solo por el período necesario para cierre, disputas u obligaciones | Exportación y supresión según corresponda; evitar una eliminación inmediata que rompa registros exigibles |
| Ficha de cliente (nombre, teléfono, email) | Mientras sea necesaria para reservas, atención y relación comercial, con revisión periódica | Suprimir o anonimizar ante solicitud válida o cese de finalidad, salvo excepción aplicable |
| Reservas futuras | Mientras sean necesarias para prestar y gestionar el servicio | Mantener datos operativos necesarios hasta resolución del turno |
| Reservas completadas | Historial comercial conservable mientras haya finalidad legítima y documentada; **sin plazo fijo de borrado en esta versión** | Separar datos identificatorios; aplicar minimización y revisión periódica; anonimizar cuando proceda |
| Reservas canceladas / no-shows | Mientras exista finalidad operativa legítima (p. ej., análisis de ausencias y disputas) | Revisar necesidad y eliminar identificadores cuando corresponda; sin plazo fijo por ahora |
| Notas y preferencias del cliente | Solo mientras sean necesarias para el servicio y estén justificadas | Evitar texto libre sensible; eliminar información innecesaria o identificatoria |
| Registros de facturación / pagos | Según legislación fiscal, contable y contractual aplicable | Restringir acceso; no prometer eliminación cuando exista deber de conservar |
| Logs técnicos de aplicación | **Objetivo inicial sugerido: 30 días**, sujeto a evaluación de necesidad | Evitar PII, tokens, credenciales y payloads sensibles; configuración futura |
| Logs de seguridad / auditoría | **Objetivo inicial sugerido: 90 días**, sujeto a análisis de riesgo | Retención restringida y proporcional; distinguir eventos de seguridad de datos de negocio |
| Backups | **Rotación sugerida: 30 días**, si la estrategia de recuperación lo permite | No equivale a plazo legal de respuesta a solicitudes; controlar reintroducción de datos tras restauración |
| Exportaciones temporales | Solo el tiempo imprescindible para la entrega segura | Expiración y eliminación de archivos temporales cuando se implemente |

**Nota:** Los plazos de 30 y 90 días anteriores son **propuestas operativas para logs y backups**, no una regla general para borrar reservas, ni un plazo de respuesta a solicitudes de supresión. Los períodos sin duración fija **no significan conservación perpetua**: requieren una finalidad verificable y una revisión periódica documentada. Antes de implementar, convertir las reglas abiertas en criterios operativos evaluables y jurídicamente revisados.

## 4. Derechos y solicitudes

Se prevé un procedimiento manual inicial, y más adelante autoservicio, para:

1. **Acceso / exportación:** localizar y proporcionar los datos personales que correspondan, tras verificar identidad y legitimación. No asumir que todo dato comercial o de terceros puede entregarse sin restricciones.
2. **Rectificación / actualización:** corregir datos inexactos.
3. **Supresión:** evaluar alcance, identidad, excepciones y dependencias; eliminar datos cuando corresponda.
4. **Constancia:** registrar de forma mínima la fecha, tipo de solicitud, validación, decisión, acciones y cierre, sin conservar innecesariamente copias de datos personales.

**Argentina — referencia a validar:** Ley 25.326, en particular artículos 4, 14 y 16. Como regla general, el acceso tiene un plazo de respuesta de **10 días corridos** y la rectificación/actualización/supresión que corresponda debe realizarse en un máximo de **5 días hábiles**. Confirmar cómputo, excepciones, responsables y obligaciones concretas antes del lanzamiento. **No usar 30 días como plazo universal para cumplir una solicitud de supresión en Argentina.**

La existencia de una solicitud no implica borrar automáticamente toda reserva, factura o dato de terceros: corresponde evaluar qué información debe suprimirse, cuál debe conservarse legalmente y si la anonimización es realmente irreversible.

## 5. Ejemplo conceptual de supresión futura (NO IMPLEMENTAR)

**Antes:** una reserva completada contiene `customerId`, fecha, servicio, precio, estado y notas.

**Después de una supresión válida, cuando legal y técnicamente proceda:**

- Suprimir identificadores personales del cliente y referencias identificatorias en notas, notificaciones, archivos y sistemas externos pertinentes.
- Mantener fecha, servicio, precio y estado **solo si** pueden conservarse lícitamente sin reidentificar a la persona.
- Evitar que combinaciones de datos, identificadores indirectos o enlaces entre tablas permitan reidentificación.
- No confundir `deletedAt` / soft delete con eliminación efectiva.
- Considerar procesadores, réplicas, cachés, logs y backups. Ante restauración, asegurar que las supresiones válidas sigan aplicándose.
- Conservar información mínima sobre la gestión de la solicitud solo cuando esté justificado.

Esto es un **objetivo de diseño**, no una especificación de migración ni una orden para modificar el repositorio.

## 6. Cuándo reabrir DB-003

Reevaluar antes de:

- Incorporar **clientes reales** y datos personales de producción (mínimo operativo y legal previo al lanzamiento).
- Habilitar eliminación de cuenta, portabilidad/exportación o autoservicio de privacidad.
- Expandirse a otras jurisdicciones (p. ej., Colombia o la UE).
- Añadir pagos, campañas de marketing, integraciones de mensajería, analítica individual o nuevas categorías de datos.
- Entrar en centros de estética y recopilar información sobre salud, alergias o tratamientos que pudiera ser sensible.
- Cambiar proveedores de hosting, backups, observabilidad o almacenamiento.
- Recibir una solicitud real de acceso, rectificación o supresión.

## 7. Plan futuro, fuera del alcance actual

**DB-003A — Preparación mínima previa al lanzamiento**
- Validación legal de política de privacidad, finalidades y roles.
- Inventario de datos, flujos, proveedores y base jurídica aplicable.
- Canal de contacto para solicitudes y procedimiento manual documentado con responsables y plazos.
- Capacidad segura y comprobada para responder solicitudes válidas sin afectar otros negocios.

**DB-003B — Automatización posterior, según volumen y riesgo**
- Exportación segura y verificable.
- Flujo de solicitudes de supresión con autorización y trazabilidad mínima.
- Anonimización/supresión en cascada revisada por esquema y por tenant.
- Limpieza programada de datos cuyo plazo haya vencido.
- Políticas de backups, restauración y propagación a terceros.
- Tests de aislamiento multi-tenant, permisos y no reidentificación.

## 8. Gestión de cambios

Esta política **es un borrador versionado y modificable**, no un compromiso irreversible.

- Toda revisión debe registrar fecha, versión, motivo, aprobador y efectos sobre datos ya recopilados.
- No aplicar cambios retroactivos incompatibles con derechos adquiridos, avisos previos u obligaciones legales sin análisis.
- Si se publica una versión externa, mantenerla separada de este documento interno y validar el texto con asesoría jurídica.
- Revisar al menos antes del lanzamiento y cuando cambien materialmente finalidades, países, servicios o normativa.

### Registro de versiones

| Versión | Fecha | Cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-11-16 | Borrador inicial y decisión de diferir DB-003 | Pendiente de revisión legal |

## 9. Referencias para revisión jurídica

- Ley argentina 25.326 (texto oficial): https://www.argentina.gob.ar/normativa/nacional/ley-25326-64790
- Agencia de Acceso a la Información Pública: https://www.argentina.gob.ar/aaip

---

**Recordatorio final para el agente:** `DB-003 = DIFERIDO`. Este archivo documenta una propuesta; **NO implementar, NO ejecutar borrados, NO afirmar cumplimiento**. Actualizar el seguimiento si existe y **pasar a la siguiente tarea pendiente de la auditoría**.
