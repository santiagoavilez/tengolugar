# Tengo Lugar

[Read in English](README.md)

Agenda de turnos para negocios que trabajan solo con turno previo: estudios de uñas, peluquerías, centros de estética, masajes, barberías, y profesionales independientes (primero, manicuras). Los dueños gestionan el equipo, los servicios y los horarios; cada profesional maneja su agenda; los clientes reservan un horario libre desde un link público. Funciona como servicio administrado en [tengolugar.com](https://tengolugar.com); este repositorio es su código completo.

Stack: Next.js 15, React 19, tRPC 11, Drizzle + PostgreSQL (Supabase), Clerk, Turbo + pnpm, Vitest.

## Estado y limitaciones (beta)

- Pensado para Argentina: la interfaz, los mensajes y las plantillas de WhatsApp están en castellano, y las cuentas usan la zona horaria de Argentina.
- Los pagos se hacen fuera de la app (efectivo o transferencia). El plan y el período de acceso se cargan a mano en `/admin`.
- El ingreso es solo con Google, a través de Clerk.
- No hay una versión autoalojada con soporte ([ADR 0010](docs/adr/0010-managed-saas-open-source-model.md)): todo corre en local, pero un despliegue en producción necesita tus propias cuentas de proveedores y la operación del [runbook](docs/production/OPERATIONS_RUNBOOK.md).
- Puede haber cambios incompatibles: todavía no hay versiones publicadas.

## Empezar

Necesitás Node >= 22.14, pnpm 10.6.3 y Docker.

```bash
pnpm install
cp .env.example .env        # con los valores de ejemplo corren los tests y las páginas públicas
pnpm dev:local              # Postgres local en Docker + http://localhost:3000
```

Qué funciona sin cuentas de proveedores y qué suma cada una: [CONTRIBUTING.md](CONTRIBUTING.md#fresh-setup-no-provider-accounts) y la tabla de proveedores del [README en inglés](README.md#provider-accounts).

La documentación técnica, el código y los comentarios están en inglés; la interfaz, en castellano.

## Contribuir

- Errores e ideas: abrí un issue con la plantilla que corresponda.
- Vulnerabilidades: seguí [SECURITY.md](SECURITY.md), nunca en un issue público.
- Cómo trabajar y la regla de tests y documentación: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licencia

[AGPL-3.0-only](LICENSE) © 2026 Santiago Avilez. El nombre y el logo "Tengo Lugar" no están licenciados: un fork tiene que usar los suyos.
